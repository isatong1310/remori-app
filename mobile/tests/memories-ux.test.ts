import test from 'node:test';
import assert from 'node:assert/strict';
import { BaselinePrompts } from '../src/lib/baseline-prompts';
import { ChatSession } from '../src/lib/chat-session';
import { PushRegistration, type PushDevice } from '../src/lib/push-registration';
import type { CallApi } from '../src/lib/api';

const storage = () => { const values = new Map<string,string>(); return {getItem:async(key:string)=>values.get(key)??null,setItem:async(key:string,value:string)=>{values.set(key,value);},removeItem:async(key:string)=>{values.delete(key);}}; };
test('最初の任意の入口：対象外では消費せず、同時呼出し・再起動では一度、別の本人には別',async()=>{
  const store=storage(), prompts=new BaselinePrompts(store);
  assert.equal(await prompts.claim('a',false),false);
  assert.deepEqual(await Promise.all([prompts.claim('a',true),prompts.claim('a',true)]),[true,false]);
  assert.equal(await new BaselinePrompts(store).claim('a',true),false);
  assert.equal(await prompts.claim('b',true),true);
});
test('写真の準備から離れ、同じ本人・思い出へ戻ったときだけ枚数を引き継ぎ、送信を中断する',async()=>{
  let aborted=false;
  const api=(async(path,options)=>{
    assert.ok(path.endsWith('/prep'),'写真の準備中に会話を始めない');
    options!.stream!.accepted(); options!.stream!.event({t:'prep',completed:2,total:3,current:3});
    await new Promise((_resolve,reject)=>options!.signal!.addEventListener('abort',()=>{aborted=true;reject(new DOMException('Aborted','AbortError'));},{once:true}));
  }) as CallApi;
  const config={api,pageId:'resume-page',userId:'a',mediaCount:3,initial:[],finished:async()=>{}};
  const session=new ChatSession(config), running=session.start();
  await new Promise(resolve=>setImmediate(resolve));session.dispose();await running;
  assert.equal(aborted,true);
  assert.deepEqual(new ChatSession(config).getSnapshot().prepProgress,{completed:2,total:3,current:3});
  assert.equal(new ChatSession({...config,userId:'b'}).getSnapshot().prepProgress,undefined);
  assert.equal(new ChatSession({...config,pageId:'other'}).getSnapshot().prepProgress,undefined);
});
test('通知は未回答と旧askedを次回も聞き、設定でオンからオフにすると宛先も解除する',async()=>{
  const store=storage();await store.setItem('remori.push.choice.a','asked');
  let allowed=true; const calls:string[]=[];
  const device:PushDevice={platform:'ios',permission:async()=>allowed,request:async()=>allowed,token:async()=>'fixture-token',dismiss:async()=>{}};
  const api=(async(_path,options)=>{calls.push(options!.method!);return {ok:true};}) as CallApi;
  const push=new PushRegistration(store,device);push.setOwner('a');
  assert.equal(await push.ask('a'),true);push.releaseAsk('a');assert.equal(await push.ask('a'),true);
  assert.equal(await push.status('a'),'unanswered');await push.choose('a',true,api);assert.equal(await push.status('a'),'on');
  allowed=false;assert.equal(await push.status('a'),'blocked');
  await push.choose('a',false,api);assert.equal(await push.status('a'),'off');assert.deepEqual(calls,['POST','DELETE']);
  push.releaseAsk('a');assert.equal(await push.ask('a'),false);
});

test('通知の宛先解除に失敗したときはオフ扱いにせず、再試行で解除する',async()=>{
  const store=storage();
  await store.setItem('remori.push.choice.a','yes');
  await store.setItem('remori.push.token.a','fixture-token');
  const device:PushDevice={platform:'ios',permission:async()=>true,request:async()=>true,token:async()=>'fixture-token',dismiss:async()=>{}};
  let failed=true;
  const api=(async(_path,options)=>{
    assert.equal(options!.method,'DELETE');
    if(failed) throw new Error('offline');
    return {ok:true};
  }) as CallApi;
  const push=new PushRegistration(store,device);push.setOwner('a');
  await assert.rejects(push.choose('a',false,api),/offline/);
  assert.equal(await push.status('a'),'on');
  assert.equal(await store.getItem('remori.push.token.a'),'fixture-token');
  failed=false;await push.choose('a',false,api);
  assert.equal(await push.status('a'),'off');
  assert.equal(await store.getItem('remori.push.token.a'),null);
});
