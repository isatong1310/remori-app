import {test} from 'node:test';
import assert from 'node:assert/strict';
import {revisit} from '../src/lib/revisit';
import type {CallApi} from '../src/lib/api';
test('振り返りは500文字までで空白だけを送らない',async()=>{
  const api=(async()=>assert.fail('送らない')) as CallApi;
  await assert.rejects(revisit(api,'page','  '));await assert.rejects(revisit(api,'page','あ'.repeat(501)));
});
test('振り返りの本文・中断信号と成功を確認',async()=>{
  const signal=new AbortController().signal;
  const api=(async(path,options)=>{assert.equal(path,'/api/p/page/revisit');assert.equal(options?.method,'POST');assert.deepEqual(options?.body,{answer:'今も大切'});assert.equal(options?.signal,signal);return {ok:true};}) as CallApi;
  await revisit(api,'page',' 今も大切 ',signal);
  await assert.rejects(revisit((async()=>({ok:false})) as CallApi,'page','今も大切'));
  await assert.rejects(revisit((async()=>{throw new Error('切断');}) as CallApi,'page','今も大切'),/切断/);
});
test('返事が切れても同じ送信IDを渡し、戻った本人の回答時刻を保つ',async()=>{
  const requestId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',sent:unknown[]=[];
  const saved={answer:'今も大切',created_at:'2026-11-01T00:00:00Z'};
  const api=(async(_path,options)=>{sent.push(options?.body);if(sent.length===1)throw new Error('返信だけ切断');return {ok:true,revisit:saved};}) as CallApi;
  await assert.rejects(revisit(api,'page',' 今も大切 ',undefined,requestId),/返信だけ切断/);
  assert.deepEqual(await revisit(api,'page','今も大切',undefined,requestId),saved);
  assert.deepEqual(sent,[{answer:'今も大切',requestId},{answer:'今も大切',requestId}]);
});
