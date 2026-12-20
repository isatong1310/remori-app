import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterBinding, bindPage, videoDestination } from '../src/lib/binding';
import type { CallApi } from '../src/lib/api';
import type { OwnerPage } from '../src/lib/page';
test('お祝いは初回の3・6ページだけ',()=>{
  for(const count of [1,2,3,4,5,6])for(const firstTime of [true,false])assert.equal(afterBinding({count,firstTime,trips:[]}),firstTime&&count===3?'three':firstTime&&count===6?'complete':'home');
  assert.equal(afterBinding(null),'home');
});
test('動画は完了とURLの両方を確認する',()=>{
  const view={memory:{status:'simmering'},video:{status:'done',url:null}} as OwnerPage;
  assert.equal(videoDestination(view),'making');view.video!.url='mock.mp4';assert.equal(videoDestination(view),'ready');view.video!.status='failed';assert.equal(videoDestination(view),'making');view.memory!.status='cooking';assert.equal(videoDestination(view),'talk');view.memory!.status='served';assert.equal(videoDestination(view),'bound');
});
test('結ぶAPIはPOSTの空オブジェクト・中断信号を渡す',async()=>{
  const signal=new AbortController().signal,result={count:3,firstTime:true,trips:[]};
  const api=(async(path,options)=>{assert.equal(path,'/api/p/page-id/bind');assert.equal(options?.method,'POST');assert.deepEqual(options?.body,{});assert.equal(options?.signal,signal);return result;}) as CallApi;
  assert.equal(await bindPage(api,'page-id',signal),result);
});

test('動画の確認：手動と自動は重ねず、切断後も読み直し、閉じたら中断する', async (t) => {
  const { watchVideo } = await import('../src/lib/binding');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls=0, errors=0, release:()=>void=()=>{};
  let signal:AbortSignal|undefined;
  const watch=watchVideo(async s=>{signal=s;calls++;await new Promise<void>(r=>{release=r;});if(calls===1)throw Error('offline');},()=>{errors++;});
  t.mock.timers.tick(5000);
  await Promise.resolve();
  const manual=watch.check();
  assert.equal(calls,1);
  release();await manual;
  assert.equal(errors,1);
  t.mock.timers.tick(5000);await Promise.resolve();
  assert.equal(calls,2);
  const pending=watch.check();
  watch.stop();assert.equal(signal?.aborted,true);
  release();await pending;
  t.mock.timers.tick(20000);await Promise.resolve();
  assert.equal(calls,2);
});
