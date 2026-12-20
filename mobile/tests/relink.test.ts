import test from 'node:test';
import assert from 'node:assert/strict';
import { markRelinked, newPageId, relinkFailure, RelinkSubmission, relinkTrips } from '../src/lib/relink';
import { ApiError, createApi, type CallApi } from '../src/lib/api';
import type { HomeData } from '../src/lib/home';

test('確認後のPOSTは元ページ・新ページだけとBearer・REMORIのしるしを送る', async () => {
  const api = createApi({ auth: {getSession:async()=>({access_token:'test-token',expires_at:Date.now()/1000+3600,user:{id:'owner'}}),refreshSession:async()=>null,unauthorized:async()=>{}}, fetcher:async (url,options)=> {
    assert.equal(url,'https://remori.jp/api/relink'); assert.equal(options?.method,'POST');
    assert.deepEqual(JSON.parse(String(options?.body)),{fromPageId:'old-page',toPageId:'new-page'});
    assert.equal(new Headers(options?.headers).get('Authorization'),'Bearer test-token');
    assert.equal(new Headers(options?.headers).get('X-Remori-Open'),'test-proof');
    return new Response(JSON.stringify({ok:true,title:'旅',position:null}));
  }});
  assert.deepEqual(await new RelinkSubmission(api,()=> 'test-proof').submit('old-page','new-page',new AbortController().signal),{ok:true,title:'旅',position:null});
});
test('再描画前の連打も一回だけ。成功済みの旅を再送しない', async () => {
  let count=0, release!:(value:unknown)=>void;
  const api=(async()=>{count++;return new Promise<unknown>(resolve=>{release=resolve;});}) as CallApi;
  const submit=new RelinkSubmission(api,()=> 'proof'), signal=new AbortController().signal;
  const first=submit.submit('old-page','new-page',signal);
  assert.equal(await submit.submit('old-page','new-page',signal),undefined); assert.equal(count,1);
  release({ok:true,title:null,position:3}); assert.equal((await first)?.position,3);
  assert.equal(await submit.submit('old-page','another-page',signal),undefined); assert.equal(count,1);
});
test('失敗した旅は完了とせず、再スキャン後に送れる', async () => {
  let count=0;
  const api=(async()=>{if(++count===1)throw new ApiError('使用済み',409,'PAGE_USED');return {ok:true,title:null,position:1};}) as CallApi;
  const submit=new RelinkSubmission(api,()=> 'proof'), signal=new AbortController().signal;
  await assert.rejects(submit.submit('old-page','used-page',signal),{code:'PAGE_USED'});
  assert.equal((await submit.submit('old-page','empty-page',signal))?.position,1);
});
for(const [code,action] of [['PAGE_USED','scan'],['OTHER_OWNER','scan'],['UNLINKED','scan'],['NO_ROOM','scan'],['MISSING','scan'],['NOT_OPENED','home'],['SIGNED_OUT','login']]) {
  test(`${code}のサーバー文言をそのまま表示し、次の操作を分ける`,()=> {
    assert.deepEqual(relinkFailure(new ApiError(`サーバーの${code}の文言`,409,code)),{message:`サーバーの${code}の文言`,action});
  });
}
test('しるしなし・中断済み・同じページではPOSTを送らない', async()=> {
  let calls=0;
  const api=(async()=>{calls++;return {ok:true,title:null,position:1};}) as CallApi;
  await assert.rejects(new RelinkSubmission(api,()=>null).submit('old-page','new-page',new AbortController().signal),{code:'NOT_OPENED'});
  await assert.rejects(new RelinkSubmission(api,()=> 'proof').submit('old-page','old-page',new AbortController().signal),/同じページ/);
  const controller=new AbortController();controller.abort();
  assert.equal(await new RelinkSubmission(api,()=> 'proof').submit('old-page','new-page',controller.signal),undefined);
  assert.equal(calls,0);
});
test('取消後・別のしるしになった後の応答は完了としない', async()=> {
  let release!:(value:unknown)=>void;
  const api=(async()=>new Promise<unknown>(resolve=>{release=resolve;})) as CallApi;
  const controller=new AbortController(), submit=new RelinkSubmission(api,()=> 'proof');
  const first=submit.submit('old-page','new-page',controller.signal);controller.abort();release({ok:true,title:null,position:3});assert.equal(await first,undefined);
  let proof='first';const next=new RelinkSubmission(api,()=>proof).submit('old-page','new-page',new AbortController().signal);
  proof='changed';release({ok:true,title:null,position:3});await assert.rejects(next,{code:'NOT_OPENED'});
});
test('不正な成功応答や番号を成功扱いにしない', async()=> {
  for(const value of [{ok:false,title:null,position:1},{ok:true},{ok:true,title:null,position:0},{ok:true,title:null,position:'3'}]) {
    const submit=new RelinkSubmission((async()=>value) as CallApi,()=> 'proof');
    await assert.rejects(submit.submit('old-page','new-page',new AbortController().signal),/確かめられなかった/);
  }
});
test('REMORIの底と元ページを新しいページとして受け付けない',()=> {
  assert.throws(()=>newPageId({kind:'remori',id:'remori'},'old-page'),/新しい本/);
  assert.throws(()=>newPageId({kind:'page',id:'old-page'},'old-page'),/同じページ/);
  assert.equal(newPageId({kind:'page',id:'new-page'},'old-page'),'new-page');
});

test('つなぎ直し一覧は旅の目次だけ。空ページと中身を持ち込まない', () => {
  const page = { id: 'old-page', title: '旅', photo: null, startDate: null, endDate: null, placeName: null, status: 'served', video: 'secret', chat: ['secret'] };
  const data = { books: [{ pages: [page, { ...page, id: 'empty-page', status: null }] }] } as unknown as HomeData;
  assert.deepEqual(relinkTrips(data), [{ id: 'old-page', title: '旅', photo: null, startDate: null, endDate: null, placeName: null }]);
});
test('完了の印は今回成功した旅だけに付け、同名の別の旅と区別する', () => {
  const initial = new Set<string>();
  const once = markRelinked(initial, 'page-a');
  const twice = markRelinked(once, 'page-b');
  assert.equal(initial.size, 0);
  assert.deepEqual([...once], ['page-a']);
  assert.deepEqual([...twice], ['page-a', 'page-b']);
  assert.equal(markRelinked(twice, 'page-a').size, 2);
});
