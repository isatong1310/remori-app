import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCarry, applyChangeReaction, carryInsight, confirmChange } from '../src/lib/change-confirmation';
import { parseKizuki } from '../src/lib/talk';
import type { CallApi } from '../src/lib/api';
import type { HomeData } from '../src/lib/home';

const fixture=():HomeData=>({bookCount:0,books:[],remoriName:'リモリ',selfName:'架空',reflection:null,kizuki:{talk:{state:'none'},questions:[],changes:[],insight:{id:'i',aboutId:'b',createdAt:'2026-10-30',metaphor:'',meaning:'同じ速度でなくても一緒にいられるのかも。',change:'待つ側になったのかも。',trips:['海','湖'],question:'一緒に動く時間とそれぞれのペース、どちらを大事にしたい？',sides:['一緒に動く時間','それぞれのペース'],reaction:null,carried:null,format:'finding',evidence:[{eventId:'a',title:'海',scene:'待つ友だち'},{eventId:'b',title:'湖',scene:'隣で待った'}]},connections:[{id:'i:a:b',from:'a',to:'b',text:'同じ速度でなくても一緒にいられるのかも。',confirmed:false}],thread:[{id:'b',title:'湖',date:null,heavy:false,label:null,valued:null,change:'待つ側になったのかも。'}]}});

test('訂正の理由・一言・今の答えをしるし付きで送り、問いを直ちに表示する',async()=>{
  const sent:{path:string;body:unknown;proof?:string}[]=[];
  const api=(async(path,options)=>{sent.push({path,body:options?.body,proof:options?.proof});return {ok:true};}) as CallApi;
  await confirmChange(api,'proof','insight:i','partly',undefined,undefined,'ひとりの時間だけではない','meaning');
  await carryInsight(api,'proof','i','keep',undefined,undefined,'both');
  assert.deepEqual(sent[0],{path:'/api/kizuki',proof:'proof',body:{kind:'react',key:'insight:i',reaction:'partly',words:'ひとりの時間だけではない',reason:'meaning'}});
  assert.deepEqual(sent[1].body,{kind:'carry_insight',insightId:'i',choice:'keep',initialLeaning:'both'});
  const carried=applyCarry(fixture(),'i','keep','both');
  assert.equal(carried.kizuki?.questions[0].state,'waiting');
  assert.equal(carried.kizuki?.insight?.initialLeaning,'both');
});

test('一部違う・違うの直後に、その仮説の糸と変化を取り下げる',()=>{
  for(const reaction of ['partly','no'] as const){
    const next=applyChangeReaction(fixture(),'insight:i',reaction,'別の意味だった','meaning');
    assert.equal(next.kizuki?.thread?.[0].change,null);
    assert.deepEqual(next.kizuki?.connections,[]);
    const parsed=parseKizuki(next.kizuki);
    assert.equal(parsed?.insight?.ownWords,'別の意味だった');
    assert.equal(parsed?.insight?.reason,'meaning');
    assert.equal(parsed?.insight?.evidence?.length,2);
  }
  assert.equal(applyChangeReaction(fixture(),'insight:i','yes').kizuki?.connections?.[0].confirmed,true);
});

test('前後の答えの確認は元の比較と他の候補を変えずに反映する',()=>{
  const data=fixture();
  data.kizuki!.comparisons=[{key:'answer:q',question:'どちら？',before:{title:'持っていくとき',answer:'どっちも'},after:{title:'湖',answer:'それぞれのペース'},state:'changed',reaction:null}];
  const next=applyChangeReaction(data,'answer:q','no');
  assert.equal(next.kizuki?.comparisons?.[0].reaction,'no');
  assert.equal(next.kizuki?.comparisons?.[0].before.answer,'どっちも');
  assert.equal(data.kizuki!.comparisons[0].reaction,null);
  assert.deepEqual(next.kizuki?.insight,data.kizuki!.insight);
});
