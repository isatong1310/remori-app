import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCarry, applyChangeReaction } from '../src/lib/change-confirmation';
import type { HomeData } from '../src/lib/home';
import { firstSteps, firstStepsDone, parseStatus } from '../src/lib/status';
import { parseKizuki } from '../src/lib/talk';

const insight={id:'i1',createdAt:'2026-10-23T00:00:00Z',metaphor:'きみは、同じ席の常連さんみたい。',meaning:'海でも山でも、いつもの場所を選んでいるのかも。',change:'前の海では人に任せていたけど、山では自分で決めたのかも。',trips:['海','山'],question:'いつもの場所と、まだ知らない場所、次の旅ではどっちを大事にしたい？',carried:null,reaction:null};
const kizuki={talk:{state:'none'},questions:[],changes:[],insight,insights:[{id:'i0',createdAt:'2026-10-01T00:00:00Z',metaphor:'前のたとえ',trips:['海'],reaction:'no'}]};

test('いまのきみ：最新とこれまでを受け取る。これまでの「違う」も答えとして保つ。古いサーバー（insightなし）でも読める',()=>{
  const parsed=parseKizuki(kizuki)!;
  assert.equal(parsed.insight?.metaphor,insight.metaphor);
  assert.deepEqual(parsed.insight?.trips,['海','山']);
  assert.equal(parsed.insight?.change,insight.change);
  // 前とくらべてがない古い「いまのきみ」も読める
  const { change: _drop, ...older } = insight; void _drop;
  assert.equal(parseKizuki({...kizuki,insight:older})!.insight?.change,'');
  assert.equal(parsed.insights?.[0].reaction,'no');
  assert.equal(parseKizuki({...kizuki,insight:null})!.insight,null);
  const old=parseKizuki({talk:{state:'none'},questions:[],changes:[]})!;
  assert.equal(old.insight,undefined);
  assert.throws(()=>parseKizuki({...kizuki,insight:{...insight,metaphor:3}}));
});

test('いまのきみへの答えと「持っていく」を、その場のホームに映す。別のidには触れない',()=>{
  const data:HomeData={bookCount:0,books:[],reflection:null,remoriName:null,selfName:null,kizuki:parseKizuki(kizuki)};
  assert.equal(applyChangeReaction(data,'insight:i1','partly').kizuki?.insight?.reaction,'partly');
  assert.equal(applyChangeReaction(data,'insight:other','yes'),data);
  assert.equal(applyCarry(data,'i1','keep').kizuki?.insight?.carried,'keep');
  assert.equal(applyCarry(data,'other','keep'),data);
});

test('はじめにやること：REMORIと最初の旅の2つ。全部できたら出さない。読めない形は断る',()=>{
  const page=(status:string|null)=>({id:'p',position:1,title:null,placeName:null,status,photo:null,startDate:null,endDate:null,lat:null,lng:null});
  const fresh=parseStatus({bookCount:0,books:[],remoriName:null,selfName:null,hasRemori:false});
  assert.deepEqual(firstSteps(fresh).map(s=>s.done),[false,false]);
  const withBook=parseStatus({bookCount:1,books:[{id:'b',volume:1,pages:[page(null)]}],remoriName:null,selfName:'あおい',hasRemori:true});
  assert.deepEqual(firstSteps(withBook).map(s=>s.done),[true,false]);
  assert.equal(withBook.selfName,'あおい');
  const done=parseStatus({bookCount:1,books:[{id:'b',volume:1,pages:[page('registered')]}],remoriName:'リモ',selfName:null,hasRemori:true});
  assert.equal(firstStepsDone(done),true);
  assert.throws(()=>parseStatus({bookCount:0,books:[],remoriName:null,selfName:null}));
  assert.throws(()=>parseStatus({bookCount:2,books:[],remoriName:null,selfName:null,hasRemori:true}));
});

test('「違う」の直後に対象の旅の糸だけから1文を消す。同じ名前・同じ文の別の旅を消さない',()=>{
  const trip = { id: 'trip1', title: '海', date: null, heavy: false, label: '名前', valued: '景色', change: insight.change };
  const data: HomeData = { bookCount: 0, books: [], reflection: null, remoriName: null, kizuki: parseKizuki({ ...kizuki, insight: { ...insight, aboutId: 'trip1' }, thread: [trip, { ...trip, id: 'trip2' }] }) };
  const no = applyChangeReaction(data, 'insight:i1', 'no');
  assert.equal(no.kizuki?.thread?.[0].change, null);
  assert.equal(no.kizuki?.thread?.[0].label, '名前');
  assert.equal(no.kizuki?.thread?.[1].change, insight.change);
  assert.equal(applyChangeReaction(no, 'insight:i1', 'yes').kizuki?.thread?.[0].change, insight.change);
  assert.equal(parseKizuki(kizuki)?.insight?.aboutId, undefined, '以前のサーバーの応答も読む');
});

test('はじめての説明：見たら同じ端末では出さない。記録が読めないときは出さずに進める',async()=>{
  const { IntroMemory } = await import('../src/lib/intro');
  const store=new Map<string,string>();
  const memory=new IntroMemory({getItem:async k=>store.get(k)??null,setItem:async(k,v)=>{store.set(k,v);},removeItem:async k=>{store.delete(k);}});
  assert.equal(await memory.seen(),false);
  await memory.markSeen();
  assert.equal(await memory.seen(),true);
  const broken=new IntroMemory({getItem:async()=>{throw new Error('x');},setItem:async()=>{throw new Error('x');},removeItem:async()=>{}});
  assert.equal(await broken.seen(),true);
  await broken.markSeen();
});

test('本とREMORIをつないだメールを端末に覚える：大文字・空白をそろえる。読めないときは無しとして進める',async()=>{
  const { OwnerEmailMemory, normalizeEmail } = await import('../src/lib/owner-email');
  const store=new Map<string,string>();
  const memory=new OwnerEmailMemory({getItem:async k=>store.get(k)??null,setItem:async(k,v)=>{store.set(k,v);},removeItem:async k=>{store.delete(k);}});
  assert.equal(await memory.read(),null);
  await memory.remember('  Isa@Example.com ');
  assert.equal(await memory.read(),'isa@example.com');
  assert.equal(normalizeEmail(' A@B.jp'),'a@b.jp');
  await memory.remember('   ');
  assert.equal(await memory.read(),'isa@example.com');
  const broken=new OwnerEmailMemory({getItem:async()=>{throw new Error('x');},setItem:async()=>{throw new Error('x');},removeItem:async()=>{}});
  assert.equal(await broken.read(),null);
  await broken.remember('a@b.jp');
});

test('旅の前のきみ・きみの糸：受け取る。古いサーバー（ない）でも読める。4つそろったら送れる',async()=>{
  const { BEFORE_QUESTIONS, beforeComplete, beforeLabel } = await import('../src/lib/before-trip');
  const base={talk:{state:'none'},questions:[],changes:[]};
  const parsed=parseKizuki({...base,baseline:{valued:'景色',role:'段取り役',unplanned:'立て直した',after:'名残おしい',at:'2026-10-23T00:00:00Z'},thread:[{id:'a',title:'海',date:'2026-08-01',heavy:false,label:'朝日同好会',valued:'人',change:'前の海では…'},{id:'b',title:'冬',date:null,heavy:true,label:null,valued:null,change:null}]})!;
  assert.equal(parsed.baseline?.role,'段取り役');
  assert.equal(parsed.thread?.[0].label,'朝日同好会');
  assert.equal(parsed.thread?.[1].heavy,true);
  assert.equal(parseKizuki({...base,baseline:null})!.baseline,null);
  assert.equal(parseKizuki(base)!.baseline,undefined);
  assert.equal(beforeLabel('role','段取り役'),'段取りをする');
  assert.equal(beforeComplete({valued:'景色',role:'段取り役',unplanned:'立て直した'}),false);
  assert.equal(beforeComplete({valued:'景色',role:'段取り役',unplanned:'立て直した',after:'名残おしい'}),true);
  assert.equal(beforeComplete({valued:'景色',role:'わからない',unplanned:'立て直した',after:'名残おしい'}),false);
  assert.equal(BEFORE_QUESTIONS.length,4);
});

test('いまのきみを作れなかったしるしを受け取る（古いサーバーにはない）',()=>{
  const base={talk:{state:'none'},questions:[],changes:[]};
  assert.equal(parseKizuki({...base,insight:null,insightFailed:true})!.insightFailed,true);
  assert.equal(parseKizuki({...base,insight:null})!.insightFailed,undefined);
});
