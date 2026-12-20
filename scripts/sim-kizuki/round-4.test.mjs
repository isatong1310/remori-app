import test from 'node:test';
import assert from 'node:assert/strict';
import { loader } from './runtime.mjs';
const load = loader({ 'server-only': {} });
const guard = await load('src/lib/server/cooking/reply-check.ts');
const steps = await load('src/lib/server/kizuki/steps.ts');
const { buildConnections } = await load('src/lib/server/kizuki/connections.ts');
const { carriedTurnGuide } = await load('src/lib/server/cooking/carried.ts');
const reply = (text, stop_reason = 'end_turn') => ({ stop_reason, content: [{ type: 'text', text }] });

test('日本語の後ろ・改行・道具の値の内部指示を表示前に止め、1回だけ作り直す', async () => {
  for (const text of ['Pick now for keep reason.', 'その時間だったんだね。Pick now for keep reason.', 'ありがとう。\nChoose a photo now.']) assert.equal(guard.replyHasInternalInstruction(reply(text)), true);
  assert.equal(guard.replyHasInternalInstruction({ content: [{type:'tool_use', input:{closing:'Pick now for keep reason.'}}] }), true);
  assert.equal(guard.replyHasInternalInstruction(reply('京都のBlue Bottle Coffeeで過ごしたんだね。')), false);
  const notes = [];
  const checked = await guard.checkedReply(async note => { notes.push(note); return reply(notes.length === 1 ? 'うん。Pick now for keep reason.' : 'その場面、聞かせて？'); });
  assert.equal(notes.length, 2); assert.equal(checked.content[0].text, 'その場面、聞かせて？');
  let calls = 0;
  await assert.rejects(guard.checkedReply(async () => { calls++; return reply('Pick now for keep reason.'); }), /再び混入/);
  assert.equal(calls, 2);
  calls = 0;
  await assert.rejects(guard.checkedReply(async () => { calls++; return reply('Pick now for keep reason.', 'refusal'); }), /表示しない/);
  assert.equal(calls, 1);
  await assert.rejects(guard.checkedReply(async () => reply('Pick now for keep reason.'), async () => false), /上限/);
  for (const text of ['ret\nおかえり。','m\nおかえり。','%%%{0:最初の発言}%%%\n台本の聞き方でやる。',"['おかえり。[[pick]]', 'どの写真？[[pick]]']"]) assert.equal(guard.replyHasInternalInstruction(reply(text)),true);
  assert.equal(guard.replyHasInternalInstruction({content:[{type:'tool_use',name:'propose_insight',input:{label:'x',sentence:'x',inner:'x'}}]}),true);
});
test('両方・どちらでもないの後は共通点の問い。形の二択比較には使わない', () => {
  for (const word of ['どっちも', 'どちらでもない']) {
    const sides=['歩く時間','待つ時間'], own=[`${word}。歩く時間も待つ時間も大切。`];
    assert.equal(steps.checkOffer({sides,question:'歩く時間と待つ時間、どちらを大事にしたい？'},own,own).ok,false);
    const checked=steps.checkOffer({sides,question:steps.commonQuestion(sides),matches_pair:'same'},own,own);
    assert.equal(checked.ok,true);assert.equal(checked.offer.pairOrder,null);
  }
});
test('言い直した意味の糸は本人の言葉になり、場面の否定・引用の持ち出しは復活しない', () => {
  const events=['a','b'].map(id=>({id,heavy:false,bookWords:[]}));
  const finding={id:'f',meaning:'ぼくの仮説',reaction:'partly',evidence:[{eventId:'a'},{eventId:'b'}],feedback:{reaction:'partly',reason:'meaning',words:'みんなの歩きやすさを整えたい'}};
  const links=buildConnections(events,[finding]);
  assert.equal(links.length,1);assert.equal(links[0].text,finding.feedback.words);assert.equal(links[0].confirmed,true);assert.equal(links[0].corrected,true);
  assert.equal(buildConnections(events,[{...finding,feedback:{...finding.feedback,reason:'scene'}}]).length,0);
  assert.equal(buildConnections([{...events[0],bookWords:[finding.feedback.words]},events[1]],[finding]).length,0);
});
test('持ってきた問いを回数で強制せず、拒否では理由を聞かずに引く', () => {
  const carry={question:'歩く時間と待つ時間に共通しているのは何だろう？',sides:['歩く時間','待つ時間']};
  const history=Array.from({length:4},()=>({role:'user',content:'街を歩いた'}));
  assert.match(carriedTurnGuide(history,carry),/つながらないなら見送り/);
  assert.match(carriedTurnGuide([...history,{role:'user',content:'その質問はいい'}],carry),/理由を聞かずすぐ引き/);
});
