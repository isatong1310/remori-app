import test from 'node:test';
import assert from 'node:assert/strict';
import { loader } from '../../../../scripts/sim-kizuki/runtime.mjs';
const load=loader({}), turn=await load('src/lib/server/cooking/turn.ts');
const {planQuality,reviewedQuality}=await load('src/lib/server/cooking/quality.ts');
const a=content=>({role:'assistant',content}),u=content=>({role:'user',content});
// すべて架空。AIの返事も固定し、本人の写真・会話・AI APIを使わない。
const fixtures=[
  {name:'よく話す人',history:[u('【開始】開始合図'),a('[[photo:1]]どんな音だった？'),u('風車の音が心地よかった。'),a('[[photo:2]]窓からは？'),u('路面電車の窓から川が見えた。'),a('[[photo:3]]ここでは？'),u('小さなパン屋に寄れてうれしかった。'),a('[[photo:4]]橋では？'),u('夕方の橋は静かだった。'),a('[[photo:5]]どんな歩き方だった？'),u('自分の歩幅で歩けた。'),a('[[keep]]何を覚えていたい？'),u('自分で選んだ時間を覚えていたい。')],quote:'自分の歩幅で歩けた。',expected:[6,6,4,1,1,0,6]},
  {name:'短く答える人',history:[u('【開始】開始合図'),a('[[photo:1]]ここでは？'),u('風が気持ちよかった。'),a('[[keep]]何を残したい？'),u('うん。'),u('【結ぶ】結ぶ合図')],quote:'風が気持ちよかった。',expected:[6,6,0,0,1,0,2]},
  {name:'声で話して誤りが多い人',history:[a('[[photo:1]]ここでは？'),u('えっと、なんか、えっと、その、きしゃに、なんかのってあの、なんかほっとしたというかね。'),a('[[photo:2]]そのあと？'),u('きしゃでほっとした。'),a('[[keep]]何を覚えていたい？'),u('えっと、その、じぶんでえらべたじかんをおぼえていたい。')],quote:'',edit:{quote:'汽車でほっとした。',keep_quote:'自分で選べた時間を覚えていたい。'},expected:[6,6,0,1,1,1,3]},
];
for(const fixture of fixtures)test(`1102_04 成績表：${fixture.name}`,()=>{
  const media=Array.from({length:6},(_,i)=>({id:`m${i+1}`,kind:'photo'}));
  const own=turn.ownWords(fixture.history.filter(m=>m.role==='user'&&!m.content.startsWith('【')).map(m=>m.content));
  const words=turn.finishWords({},'',own,turn.keepReplies(fixture.history));
  const quote=turn.finishQuote(fixture.quote,own.filter(s=>s!==words.keep_quote));
  const input={scenes:[{media:6,caption:''}],peak_media:5};
  const selected=turn.finishScenes(input,media,turn.photoReplies(fixture.history));
  const scenes=turn.withoutRepeats(selected.scenes,quote,words.keep_quote);
  let quality=planQuality({selectedCount:6,scenes,keepQuote:words.keep_quote,history:fixture.history});
  if(fixture.edit){assert.equal(quote,'きしゃでほっとした。');quality=reviewedQuality(quality,fixture.edit.keep_quote,true);}
  assert.deepEqual(Object.values(quality),fixture.expected);
  assert.ok(Object.values(quality).every(v=>typeof v==='number'));
  assert.equal(JSON.stringify(quality).includes('風車'),false);
});
test('1102_04 成績表：開始・差し戻し・道具の重複を往復に足さない',()=>{
  const history=[u('【開始】開始'),a('[[keep-retry]]'),u([{type:'tool_result',tool_use_id:'a',content:'【反応】合ってる'},{type:'tool_result',tool_use_id:'b',content:'【反応】合ってる'}]),u('【結ぶ】結ぶ')];
  const q=planQuality({selectedCount:1,scenes:[],keepQuote:'',history});
  assert.equal(q.turn_count,1);assert.equal(q.keep_asked,0);assert.equal(q.scene_count,0);
  assert.equal(reviewedQuality(null,'',true),undefined);
  assert.equal(reviewedQuality({...q,extra:'本文'},'',true).extra,undefined);
});
