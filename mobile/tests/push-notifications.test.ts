import test from 'node:test';
import assert from 'node:assert/strict';
import { PushRegistration, type PushDevice } from '../src/lib/push-registration';
import { notificationTarget } from '../src/lib/push-response';
import type { CallApi } from '../src/lib/api';

function setup() {
  const values = new Map<string,string>(), calls: { method: string; body: unknown }[] = [];
  let requests = 0, granted = true, token = 'ExpoPushToken[test]';
  const device: PushDevice = { platform:'ios', permission:async()=>granted, request:async()=>{requests++;return granted;}, token:async()=>token, dismiss:async()=>{} };
  const store = { getItem:async(key:string)=>values.get(key)??null, setItem:async(key:string,value:string)=>{values.set(key,value);}, removeItem:async(key:string)=>{values.delete(key);} };
  const api = (async (_path, options) => { calls.push({ method:options?.method??'GET',body:options?.body }); return { ok:true }; }) as CallApi;
  const registration = new PushRegistration(store,device);registration.setOwner('owner');
  return {registration,store,device,api,calls,requests:()=>requests,deny:()=>{granted=false;},rotate:()=>{token='ExpoPushToken[new]';}};
}
test('起動時は許可を聞かず、最初の動画の問いに断ると登録せず、再起動後も聞かない',async()=>{
  const f=setup();await f.registration.sync('owner',f.api);assert.equal(f.requests(),0);assert.deepEqual(f.calls,[]);
  assert.equal(await f.registration.ask('owner'),true);await f.registration.choose('owner',false,f.api);
  assert.equal(f.requests(),0);assert.deepEqual(f.calls,[]);
  const restart=new PushRegistration(f.store,f.device);restart.setOwner('owner');assert.equal(await restart.ask('owner'),false);
});
test('いいと答えたときだけOSの許可を聞き、拒否なら登録しない',async()=>{
  const f=setup();f.deny();await f.registration.ask('owner');await f.registration.choose('owner',true,f.api);
  assert.equal(f.requests(),1);assert.deepEqual(f.calls,[]);assert.equal(await f.registration.ask('owner'),false);
});
test('宛先の更新・端末の許可撤回・ログアウトを同じAPIで反映する',async()=>{
  const f=setup();await f.registration.choose('owner',true,f.api);await f.registration.sync('owner',f.api);
  assert.deepEqual(f.calls.map(c=>c.method),['POST','POST']);assert.equal(f.requests(),1);
  f.rotate();await f.registration.sync('owner',f.api);assert.deepEqual(f.calls.slice(-2).map(c=>c.method),['DELETE','POST']);
  f.deny();await f.registration.sync('owner',f.api);assert.equal(f.calls.at(-1)?.method,'DELETE');
  const g=setup();await g.registration.choose('owner',true,g.api);await g.registration.logout('owner',g.api);assert.equal(g.calls.at(-1)?.method,'DELETE');
});
test('登録POSTの返答を失っても、ログアウトで宛先を解除できる。解除失敗は呼び出し側へ戻す',async()=>{
  const f=setup(),fail=(async()=>{throw Error('offline');}) as CallApi;
  await assert.rejects(f.registration.choose('owner',true,fail));
  await assert.rejects(f.registration.logout('owner',fail));
  await f.registration.logout('owner',f.api);assert.equal(f.calls.at(-1)?.method,'DELETE');
});
test('OSの返事待ちにログアウトしても、遅れた許可から宛先を登録しない',async()=>{
  const f=setup();let resolve!:(value:boolean)=>void;
  f.device.request=()=>new Promise<boolean>(yes=>{resolve=yes;});
  const choosing=f.registration.choose('owner',true,f.api);await new Promise(yes=>setImmediate(yes));
  const logout=f.registration.logout('owner',f.api);resolve(true);await Promise.all([choosing,logout]);assert.deepEqual(f.calls,[]);
});
test('別の持ち主へ切り替わったら古い許可の結果を送らない',async()=>{
  const f=setup();f.registration.setOwner('other');await f.registration.choose('owner',true,f.api);assert.deepEqual(f.calls,[]);
});
test('同時に二画面が開いても問いは一度。ログアウト中の前景復帰で再登録しない',async()=>{
  const f=setup();assert.deepEqual(await Promise.all([f.registration.ask('owner'),f.registration.ask('owner')]),[true,false]);
  await f.registration.choose('owner',true,f.api);
  let done!:()=>void;f.device.dismiss=()=>new Promise<void>(resolve=>{done=resolve;});
  const logout=f.registration.logout('owner',f.api);await new Promise(yes=>setImmediate(yes));
  await f.registration.sync('owner',f.api);done();await logout;
  assert.deepEqual(f.calls.map(call=>call.method),['POST','DELETE']);
});
test('通知の行き先は完成通知の旅だけ。動画URL・別の種類・壊れたIDは受け付けない',()=>{
  const response=(data:unknown)=>({actionIdentifier:'default',notification:{request:{identifier:'ticket',content:{data}}}});
  assert.deepEqual(notificationTarget(response({kind:'video-ready',pageId:'page',ownerId:'owner'}),'default'),{pageId:'page',ownerId:'owner',requestId:'ticket'});
  for(const data of [null,{}, {kind:'ad',pageId:'page',ownerId:'owner'},{kind:'video-ready',url:'https://mock.invalid/video'},{kind:'video-ready',pageId:'../video',ownerId:'owner'}])assert.equal(notificationTarget(response(data),'default'),null);
  assert.equal(notificationTarget({...response({kind:'video-ready',pageId:'page',ownerId:'owner'}),actionIdentifier:'dismiss'},'default'),null);
});
