import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptSelection, emptyDraft, remainingMedia, reorderItem, sendSelection, type Draft, type LocalMedia } from '../src/lib/collection';
import { compressVideoToFit, mediaPreparationMessage, photoResize } from '../src/lib/media-preparation';
import { canDeleteTrip, deleteTrip } from '../src/lib/delete-trip';
import { ApiError, type CallApi } from '../src/lib/api';

test('写真・動画の残りを合計20と動画3の両方から数える', () => {
  assert.deepEqual(remainingMedia([]), { photos: 0, videos: 0, photoSlots: 20, videoSlots: 3 });
  assert.deepEqual(remainingMedia([{kind:'video'}, ...Array.from({length:18}, () => ({kind:'photo' as const}))]), { photos: 18, videos: 1, photoSlots: 1, videoSlots: 1 });
  assert.equal(remainingMedia(Array.from({length:3}, () => ({kind:'video'}))).videoSlots, 0);
  assert.equal(remainingMedia(Array.from({length:20}, () => ({kind:'photo'}))).photoSlots, 0);
});
test('動画4本の中で上限を越えた1本だけ拒否し、その後の写真も残す', () => {
  const picked = [{kind:'video' as const}, {kind:'photo' as const}, {kind:'photo' as const}];
  const result = acceptSelection(Array.from({length:3}, () => ({kind:'video'})), picked);
  assert.deepEqual(result.accepted, picked.slice(1)); assert.equal(result.rejected.length, 1);
  assert.equal(acceptSelection(Array.from({length:19}, () => ({kind:'photo'})), picked.slice(1)).accepted.length, 1);
});
test('任意の位置への移動はほかの順番を保つ。20枚の先頭から末尾・戻し・範囲外', () => {
  const items = Array.from({length:20}, (_,i) => i);
  const moved = reorderItem(items, 0, 19);
  assert.deepEqual(moved, [...items.slice(1), 0]);
  assert.deepEqual(reorderItem(moved, 19, 0), items); assert.deepEqual(reorderItem(items, -1, 4), items);
});
test('長辺2048を超えず、縦横比の自動計算を使い、小さい写真は引き延ばさない', () => {
  assert.deepEqual(photoResize(4000,3000), {width:2048}); assert.deepEqual(photoResize(3000,4000), {height:2048});
  assert.deepEqual(photoResize(800,600), {width:800}); assert.throws(() => photoResize(0,0));
});
test('動画は容量を実測し、必要な場合だけ720pへ再圧縮。失敗した生成物だけ片づける', async () => {
  const calls: number[] = [], discarded: string[] = [];
  const result = await compressVideoToFit('original', async (_uri, profile) => { calls.push(profile.bitrate); return String(profile.maxSize); }, uri => uri === '1920' ? 60*1024*1024 : 16*1024*1024, uri => { discarded.push(uri); });
  assert.equal(result, '1280'); assert.deepEqual(calls, [8_000_000, 4_000_000]); assert.deepEqual(discarded, ['1920']);
});
test('再圧縮しても入らないときは長さの案内を保ち、内部のエラーは表示しない', async () => {
  await assert.rejects(() => compressVideoToFit('original', async () => 'generated', () => 60 * 1024 * 1024, () => {}), error => {
    assert.match(mediaPreparationMessage(error, 'video'), /写真アプリで少し短くして/); return true;
  });
  assert.doesNotMatch(mediaPreparationMessage(new Error('internal failure'), 'video'), /internal/);
});
test('1枚の送信失敗後も後続を送り、再送は失敗分だけ。同じpathを使う', async () => {
  const photo = (key:string):LocalMedia => ({key,uri:key,name:key,contentType:'image/jpeg',size:100,kind:'photo',durationSec:null,takenAt:null});
  let draft:Draft = {items:[photo('a'),photo('b'),photo('c')],order:null};
  const stored = new Set<string>(), registered = new Set<string>(), puts: string[] = []; let failures=1, allocations=0;
  const api = (async (path, options) => {
    const body = options?.body as {items:{path:string}[]};
    if (path.endsWith('/uploads')) return {uploads:[{path:`memory/${++allocations}.jpg`,signedUrl:'https://example.test'}]};
    if (options?.method === 'POST') { const path=body.items[0].path; if(!stored.has(path)) throw new ApiError('ファイルの情報がおかしいみたい',400); registered.add(path); return {}; }
    if (options?.method === 'PATCH') return {};
    return {state:'owner',memory:{status:'collecting'},media:[...registered].map(path => ({id:path.split('/')[1].split('.')[0],kind:'photo',url:path,takenAt:null,durationSec:null}))};
  }) as CallApi;
  const send = () => sendSelection({api,pageId:'page',draft,save:async next => {draft=next;},signal:new AbortController().signal,put:async (_url,item) => { puts.push(item.key); if(item.key==='b' && failures-- > 0) throw Error('offline'); stored.add(item.upload!.path); }});
  await assert.rejects(send, /2番目/);
  assert.deepEqual(puts,['a','b','c']); assert.deepEqual(draft.items.map(x=>!!x.registered),[true,false,true]);
  await send(); assert.deepEqual(puts,['a','b','c','b']); assert.equal(allocations,3); assert.deepEqual(draft,emptyDraft());
});
test('削除成功後だけ端末の選択を消す。権限エラーでは残し、返事を失った再試行も完了する', async () => {
  for (const status of ['registered','collecting','cooking','simmering']) assert.ok(canDeleteTrip(status));
  assert.equal(canDeleteTrip('served'),false); assert.equal(canDeleteTrip(null),false);
  const log:string[]=[];
  const device={load:async()=>emptyDraft(),save:async()=>{log.push('save');},discard:async()=>{log.push('discard');}};
  await assert.rejects(() => deleteTrip((async()=>{throw new ApiError('結んだ旅',409,'ALREADY_BOUND');}) as CallApi,'p',device)); assert.deepEqual(log,[]);
  await deleteTrip((async()=>{throw new ApiError('ない',404,'MISSING');}) as CallApi,'p',device); assert.deepEqual(log,['save','discard']);
});
test('不正な削除応答では端末コピーを消さず、成功時は古い記録も片づける', async () => {
  let cleared=0;
  const device={load:async()=>emptyDraft(),save:async()=>{},discard:async()=>{},clear:async()=>{cleared++;}};
  await assert.rejects(()=>deleteTrip((async()=>({})) as CallApi,'p',device)); assert.equal(cleared,0);
  await deleteTrip((async()=>({ok:true})) as CallApi,'p',device);assert.equal(cleared,1);
});
