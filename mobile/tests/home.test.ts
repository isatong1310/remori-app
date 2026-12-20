import test from 'node:test';
import assert from 'node:assert/strict';
import { boundMemoryCount, groupPlaces, homeSummary, loadHome, memoryContinuation, parseHome, type HomeData, type HomePage } from '../src/lib/home';
import { placeBounds } from '../src/lib/home-map';
import type { CallApi } from '../src/lib/api';
const page=(id:string, status:string|null='served',placeName:string|null='海'):HomePage=>({id,position:1,status,placeName,title:id,photo:null,startDate:'2026-10-01',endDate:null,lat:35,lng:139});
const fixture=():HomeData=>({bookCount:1,books:[{id:'book',volume:1,pages:[page('a'),page('b','collecting'),page('c',null)]}],reflection:{tendencies:[],changes:[],trips:[]},remoriName:null});
test('旅は状態がnullでないページ。空ページを数えず、途中の旅は数える',()=>{assert.equal(homeSummary(fixture()).tripCount,2);assert.equal(homeSummary(fixture()).greeting,'きみの思い出は、2つになったよ。');});
test('言葉の確認・書き出し・完成待ちを、結んだ思い出に数えない',()=>{
  const d=fixture();d.books[0].pages=['registered','collecting','cooking','simmering','served'].map((status,i)=>page(String(i),status));
  assert.equal(boundMemoryCount(d.books),1);
  d.books[0].pages=d.books[0].pages.filter(p=>p.status!=='served');
  assert.equal(boundMemoryCount(d.books),0);
});
test('ホームのつづきは動画の状態に合わせ、未配信や言葉の確認中を完成扱いしない',()=>{
  const base=page('a','simmering');
  assert.equal(memoryContinuation(base),'言葉と動画のつづきへ');
  assert.equal(memoryContinuation({...base,renderStatus:null}),'言葉と動画のつづきへ');
  for(const renderStatus of ['queued','rendering']) assert.equal(memoryContinuation({...base,renderStatus}),'動画の進み具合を見る');
  assert.equal(memoryContinuation({...base,renderStatus:'failed'}),'動画をつくり直す');
  assert.equal(memoryContinuation({...base,renderStatus:'done'}),'動画を見て、結ぶ');
  assert.equal(memoryContinuation({...base,status:'cooking',renderStatus:'done'}),'話のつづきへ');
  assert.equal(memoryContinuation({...base,status:'registered'}),'思い出の準備をつづける');
});
test('一冊では本棚を出さない。二冊から出す',()=>{const d=fixture();assert.equal(homeSummary(d).shelf,false);d.books.push({id:'b2',volume:2,pages:[]});assert.equal(homeSummary(d).shelf,true);});
test('同じ場所をまとめ、座標なし・空ページを地図の旅数に含めない',()=>{const d=fixture();d.books[0].pages.push({...page('d'),lat:null},page('e','served','山'),page('f','served',null),page('g','served',null));const groups=groupPlaces(d.books);assert.equal(groups.length,3);assert.deepEqual(groups.map(p=>p.trips.length),[2,1,2]);});
test('空の振り返りと読み込み失敗を区別する。旅なしの言葉もウェブと同じ',()=>{const d=fixture();assert.match(homeSummary(d).reflectionText,/きみが確かめたことから/);d.books[0].pages=[];assert.equal(homeSummary(d).greeting,'最初の思い出は、アプリから登録しよう。');assert.match(homeSummary(d).reflectionText,/思い出が2つになると/);d.reflection=null;assert.match(homeSummary(d).reflectionText,/読み込めなかった/);});
test('日付が新しい根拠を持つ傾向を一つ選ぶ',()=>{const d=fixture();d.books[0].pages[1].startDate='2026-10-02';d.reflection!.tendencies=[{text:'新しい',trips:['b']},{text:'古い',trips:['a']}];assert.equal(homeSummary(d).tendency?.text,'新しい');});
test('ホーム取得にしるしと中止signalを渡し、冊数だけの応答を拒む',async()=>{const signal=new AbortController().signal;const api:CallApi=async<T>(path:string,options:Parameters<CallApi>[1])=>{assert.equal(path,'/api/home');assert.equal(options?.proof,'proof');assert.equal(options?.signal,signal);return fixture() as T;};assert.equal((await loadHome(api,'proof',signal)).books.length,1);assert.throws(()=>parseHome({bookCount:2}));});

test('1冊のまとめ：本文・準備中・旧APIを区別し、上限超過や余分なログを受け取らない',()=>{
  const data=fixture();
  assert.equal(parseHome(data).bookSummary,null);
  assert.deepEqual(parseHome({...data,bookSummary:{volume:1,text:null}}).bookSummary,{volume:1,text:null});
  assert.deepEqual(parseHome({...data,bookSummary:{volume:1,text:'海辺の6つの旅。',messages:['元の会話']}}).bookSummary,{volume:1,text:'海辺の6つの旅。'});
  assert.throws(()=>parseHome({...data,bookSummary:{volume:0,text:'本文'}}));
  assert.throws(()=>parseHome({...data,bookSummary:{volume:1,text:'海'.repeat(901)}}));
});
test('会話や動画をデータに持ち越さず、不正な座標をピンにしない',()=>{const d=fixture();d.books[0].pages[0].lat=999;const parsed=parseHome({...d,quotes:['秘密'],videoUrl:'secret'});assert.equal('quotes' in parsed,false);assert.equal('videoUrl' in parsed,false);assert.equal(parsed.books[0].pages[0].lat,null);});

test('本人の言い直し本文はホームへ持ち越さず、日付順に確かめた姿を並べる',()=>{const d=fixture();d.reflection!.trips=[{id:'new',title:'後の旅',startDate:'2026-10-02',text:'本人の発言',reaction:'partly',revised:true},{id:'old',title:'前の旅',startDate:'2026-10-01',text:'確かめた姿',reaction:'yes',revised:false}];const parsed=parseHome(d);assert.equal(parsed.reflection!.trips[0].id,'old');assert.equal(parsed.reflection!.trips[1].text,'');});

test('場所が一つでも地図の範囲を持ち、全てのピンを囲む',()=>{const d=fixture();const places=groupPlaces(d.books);const bounds=placeBounds(places);assert.ok(bounds[0]<139&&bounds[2]>139&&bounds[1]<35&&bounds[3]>35);places.push({...places[0],id:'遠方',lat:40,lng:141});assert.deepEqual(placeBounds(places),[139,35,141,40]);assert.deepEqual(placeBounds([]),[129,30,146,44]);});
