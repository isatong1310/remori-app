import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AccountDeletion} from '../src/lib/account';
import type {CallApi} from '../src/lib/api';
const api=(call:(path:string,options:Parameters<CallApi>[1])=>Promise<unknown>)=>call as CallApi;
test('しるしなしではDELETEも端末のログアウトもしない',async()=>{
  const flow=new AccountDeletion({api:api(async()=>assert.fail('削除しない')),cleanup:async()=>assert.fail('ログアウトしない')});
  await flow.remove();assert.equal(flow.getSnapshot().done,false);assert.equal(flow.getSnapshot().remoteDeleted,false);
});
test('確認後だけDELETE confirm:true、成功後に端末のログインを消す',async()=>{
  const events:string[]=[];
  const flow=new AccountDeletion({api:api(async(path,options)=>{assert.equal(path,'/api/account');assert.equal(options?.method,'DELETE');assert.deepEqual(options?.body,{confirm:true});events.push('DELETE成功');return {ok:true};}),accepted:()=>events.push('受理'),cleanup:async()=>{events.push('端末のログインを消す');}});
  flow.check(true);await flow.remove();assert.deepEqual(events,['DELETE成功','受理','端末のログインを消す']);assert.equal(flow.getSnapshot().done,true);
  await flow.remove();assert.equal(events.length,3);
});
test('サーバー失敗・不正な成功の返答では消したことにせずログアウトしない',async()=>{
  for(const call of [async()=>{throw new Error('途中で止まった');},async()=>({ok:false})]){
    const flow=new AccountDeletion({api:api(call),cleanup:async()=>assert.fail('ログアウトしない')});
    flow.check(true);await flow.remove();assert.equal(flow.getSnapshot().done,false);assert.equal(flow.getSnapshot().remoteDeleted,false);assert.ok(flow.getSnapshot().error);assert.equal(flow.getSnapshot().checked,true);
  }
});
test('実行中の連打としるし変更を防ぎ、失敗後は再試行できる',async()=>{
  let reject!:(error:Error)=>void,calls=0;
  const flow=new AccountDeletion({api:api(async()=>{calls++;if(calls===1)return new Promise((_,no)=>reject=no);return {ok:true};}),cleanup:async()=>{}});
  flow.check(true);const first=flow.remove();await flow.remove();flow.check(false);assert.equal(flow.getSnapshot().checked,true);assert.equal(calls,1);
  reject(new Error('切断'));await first;await flow.remove();assert.equal(calls,2);assert.equal(flow.getSnapshot().done,true);
});
test('端末の片付けだけ失敗したらDELETEを再送せず片付けを再試行',async()=>{
  let calls=0,cleanups=0;
  const flow=new AccountDeletion({api:api(async()=>{calls++;return {ok:true};}),cleanup:async()=>{cleanups++;if(cleanups===1)throw new Error('端末の記録を消せなかった');}});
  flow.check(true);await flow.remove();assert.equal(flow.getSnapshot().remoteDeleted,true);assert.equal(flow.getSnapshot().done,false);await flow.remove();assert.equal(calls,1);assert.equal(cleanups,2);assert.equal(flow.getSnapshot().done,true);
});
