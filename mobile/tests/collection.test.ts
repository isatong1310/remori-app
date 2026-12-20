import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, type CallApi } from '../src/lib/api';
import { chronological, collectionItems, emptyDraft, mediaId, moveItem, selectionError, sendSelection, validateFile, type Draft, type LocalMedia } from '../src/lib/collection';
import { exifDate, pickTakenAt, videoCreatedAt } from '../src/lib/media-time';
import type { Media, OwnerPage } from '../src/lib/page';
const photo = (key = 'local-1'):LocalMedia => ({key,uri:`file:///${key}.jpg`,name:`${key}.jpg`,contentType:'image/jpeg',kind:'photo',size:100,takenAt:'2026-09-14T03:00:00Z',durationSec:null});
test('20個・動画3本・30秒・50MBの境界と、不明な種類や長さを拒否する', () => {
  assert.equal(selectionError(Array.from({length:20},() => ({kind:'photo'}))),null);
  assert.equal(selectionError(Array.from({length:21},() => ({kind:'photo'}))),'写真と動画は、あわせて20までだよ');
  assert.equal(selectionError(Array.from({length:3},() => ({kind:'video'}))),null);
  assert.equal(selectionError(Array.from({length:4},() => ({kind:'video'}))),'動画は3本までだよ');
  for (const durationSec of [null,0,-1,NaN,Infinity,30.001]) assert.ok(validateFile({contentType:'video/mp4',size:100,durationSec}));
  assert.equal(validateFile({contentType:'video/mp4',size:50*1024*1024,durationSec:30}),null);
  assert.ok(validateFile({...photo(),size:50*1024*1024+1})); assert.ok(validateFile({...photo(),contentType:'text/html'}));
});
test('撮影日時を優先し、旅の前後1日外の更新日時は使わない', () => {
  const at = (s:string) => new Date(s);
  assert.equal(pickTakenAt([{date:at('2026-09-20T12:00:00Z'),trusted:false}],'2026-09-14','2026-09-14'),null);
  assert.equal(pickTakenAt([{date:at('2026-09-12T15:00:00Z'),trusted:false}],'2026-09-14','2026-09-14'),'2026-09-12T15:00:00.000Z');
  assert.equal(pickTakenAt([{date:at('2026-09-12T14:59:59Z'),trusted:false}],'2026-09-14','2026-09-14'),null);
  assert.equal(pickTakenAt([{date:at('2026-09-15T14:59:59Z'),trusted:false}],'2026-09-14','2026-09-14'),'2026-09-15T14:59:59.000Z');
  assert.equal(pickTakenAt([{date:at('2026-09-15T15:00:00Z'),trusted:false}],'2026-09-14','2026-09-14'),null);
  assert.equal(pickTakenAt([{date:at('2025-01-01Z'),trusted:true}],'2026-09-14',null),'2025-01-01T00:00:00.000Z');
  assert.equal(pickTakenAt([{date:new Date(NaN),trusted:true}],null,null),null);
  assert.equal(exifDate({DateTimeOriginal:'2026:09:14 12:34:56',OffsetTimeOriginal:'+09:00'})?.toISOString(),'2026-09-14T03:34:56.000Z');
});
test('撮った順・同時刻の安定順・日時なしの前後移動と端の境界', () => {
  const items = [{id:'none',takenAt:null},{id:'late',takenAt:'2026-09-15Z'},{id:'a',takenAt:'2026-09-14Z'},{id:'b',takenAt:'2026-09-14Z'}];
  const sorted = chronological(items); assert.deepEqual(sorted.map((x) => x.id),['a','b','late','none']);
  assert.deepEqual(moveItem(sorted,3,-1).map((x) => x.id),['a','b','none','late']);
  assert.deepEqual(moveItem(sorted,0,-1),sorted); assert.deepEqual(moveItem(sorted,3,1),sorted);
  assert.equal(items[0].id,'none');
});
test('MP4/MOV v0・v1の日時と壊れた箱。全動画を読まない', async () => {
  for (const version of [0,1]) {
    const bytes = new Uint8Array(32), view = new DataView(bytes.buffer); const enc = new TextEncoder();
    view.setUint32(0,32); bytes.set(enc.encode('moov'),4); view.setUint32(8,24); bytes.set(enc.encode('mvhd'),12); view.setUint8(16,version);
    const seconds = Date.parse('2026-09-14T01:00:00Z')/1000+2082844800;
    if (version) view.setBigUint64(20,BigInt(seconds)); else view.setUint32(20,seconds);
    assert.equal((await videoCreatedAt(32,async (start,length) => new DataView(bytes.slice(start,start+length).buffer)))?.toISOString(),'2026-09-14T01:00:00.000Z');
  }
  assert.equal(await videoCreatedAt(16,async () => new DataView(new ArrayBuffer(16))),null);
});
function fixture() {
  let draft:Draft = {items:[photo()],order:null}, failPut = false, lostRegistration = false, failOrder = false, puts = 0, allocations = 0;
  const media:Media[] = [], storage = new Set<string>(), calls:{path:string;method?:string;body?:unknown}[] = [];
  const api = (async (path:string, options:Parameters<CallApi>[1] = {}) => {
    calls.push({path,method:options.method,body:options.body});
    if (path.endsWith('/uploads')) { allocations++; return {uploads:[{path:`memory/00000000-0000-4000-8000-${String(allocations).padStart(12,'0')}.jpg`,signedUrl:'https://storage.example/upload'}]}; }
    const body = options.body as {items?:{path:string;takenAt:string;durationSec:null}[];order?:string[]};
    if (options.method === 'POST' && path.endsWith('/media')) {
      const item = body.items![0];
      if (!storage.has(item.path)) throw new ApiError('ファイルの情報がおかしいみたい',400);
      const id = item.path.split('/')[1].split('.')[0];
      if (!media.some((x) => x.id === id)) media.push({id,kind:'photo',url:'https://storage.example/photo',takenAt:item.takenAt,durationSec:null});
      if (lostRegistration) { lostRegistration = false; throw new ApiError('offline',0); } return {ok:true};
    }
    if (options.method === 'PATCH') { if (failOrder) { failOrder = false; throw new ApiError('offline',0); } return {ok:true}; }
    if (path.endsWith('/view')) return {state:'owner',page:{id:'p1',position:1},remoriName:'リモリ',memory:{status:'collecting',title:null,start_date:null,end_date:null,companions:null,companions_note:null,place_name:null,place_lat:null,place_lng:null,mode:null},media:[...media],chat:[],video:null,quote:null} as OwnerPage;
    throw new Error(path);
  }) as CallApi;
  const send = () => sendSelection({api,pageId:'p1',draft:structuredClone(draft),save:async (next) => {draft = structuredClone(next);},put:async (_url,item) => {puts++; if (failPut) {failPut=false;throw new Error('offline');} storage.add(item.upload!.path);},signal:new AbortController().signal,now:() => 1000});
  return {send,calls,media,state:() => draft,stats:() => ({puts,allocations}),failPut:() => {failPut=true;},loseRegistration:() => {lostRegistration=true;},failOrder:() => {failOrder=true;}};
}
test('PUTで切れても選択・pathを保管し、再起動相当の読込後に再送できる',async () => {
  const f = fixture(); f.failPut(); await assert.rejects(f.send); const saved = f.state(); assert.equal(saved.items.length,1); assert.equal(saved.items[0].attempted,true);
  await f.send(); assert.deepEqual(f.stats(),{puts:2,allocations:1}); assert.equal(f.media.length,1); assert.deepEqual(f.state(),emptyDraft());
});
test('登録の返事だけ失っても同じpathで再登録し、PUTも件数も増えない',async () => {
  const f = fixture(); f.loseRegistration(); await assert.rejects(f.send); assert.equal(f.state().items[0].uploaded,true);
  await f.send(); assert.deepEqual(f.stats(),{puts:1,allocations:1}); assert.equal(f.media.length,1);
  assert.deepEqual(f.calls.filter((x) => x.method === 'PATCH').at(-1)?.body,{order:[f.media[0].id]});
});
test('順番の保存が途切れてもローカルの進捗を消さず、並べかえだけ再送',async () => {
  const f = fixture(); f.failOrder(); await assert.rejects(f.send); assert.equal(f.state().items[0].registered,true);
  await f.send(); assert.deepEqual(f.stats(),{puts:1,allocations:1});
});
test('再読み込みしたサーバーの写真と送信途中の写真を二重に表示しない', () => {
  const local = {...photo(),upload:{path:'memory/abc.jpg',signedUrl:'https://example.test',issuedAt:0}};
  const media:Media[] = [{id:'abc',kind:'photo',url:'https://example.test/photo',takenAt:null,durationSec:null}];
  assert.equal(mediaId(local),'abc'); assert.equal(collectionItems(media,{items:[local],order:null}).length,1);
});
