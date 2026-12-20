import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loader } from '../../../../scripts/sim-kizuki/runtime.mjs';

const load = loader({ 'server-only': {} });
const { createMaterialBook, addMaterial } = await load('src/lib/server/cooking/material-book.ts');
const { sentenceAudit, questionAudit, displaySentences } = await load('src/lib/server/cooking/dialogue-audit.ts');
const { materialReplyReviewNotes } = await load('src/lib/server/cooking/material-honesty.ts');
const { materialQuestionProblems } = await load('src/lib/server/cooking/material-dialogue.ts');
const { confirmedInsight, insightConfirmed, turnGuide, materialTurnPhase } = await load('src/lib/server/cooking/turn.ts');
const { checkedReply, replyHasInternalInstruction } = await load('src/lib/server/cooking/reply-check.ts');
// 実APIの19/20-response.jsonを加工せず保存。文面をテストの都合で成功形へ直さない。
const realOpening = JSON.parse(await readFile(new URL('./fixtures/1102_07-opus-opening.json', import.meta.url), 'utf8'));
const realDraft = JSON.parse(await readFile(new URL('./fixtures/1102_07-opus-retry-draft.json', import.meta.url), 'utf8'));
const text = value => ({ content: [{ type: 'text', text: value }] });
const ownerBook = (words = 'どこにいても考え事する') => {
  let book = createMaterialBook('fictional', { title: '架空の散歩' });
  book = addMaterial(book, { id: 'read:lift', kind: 'scene', source: 'reading', sure: true, mediaId: 'v1', text: 'リフトが動いている', uses: { video: ['scene'], self: [] } });
  return addMaterial(book, { id: 'answer:1', kind: 'words', source: 'owner', sure: true, text: words, uses: { video: ['quote'], self: ['valued'] } });
};
const proposal = (id, changes = {}) => ({ role: 'assistant', content: [{ type: 'tool_use', id, name: 'propose_insight', input: { label: '風の音', sentence: '「風の音を残したい」が今回の芯なのかも。', inner: '「風の音を残したい」という言葉で結びたいのかも。', ...changes } }] });
const reaction = (id, words) => ({ role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: `【反応】${words}` }] });

test('1102_07：本物Opusの初回案内を作り直さず表示し、登録名の根拠も残す', async () => {
  const book = createMaterialBook('fictional-talkative', { title: '図形の庭を歩いた日' });
  assert.deepEqual(materialReplyReviewNotes(realOpening, book), []);
  assert.deepEqual(materialQuestionProblems(realOpening, { phase: 'question' }), []);
  const rows = sentenceAudit(realOpening, book);
  assert.deepEqual(rows.flatMap(row => row.evidence).find(item => item.quote === '図形の庭を歩いた日').materialIds, ['registration:title']);
  assert.ok(rows.every(row => row.semanticReview === '要確認'), '自然に通ることと内容の人による合格は別');
  let calls = 0;
  const actual = await checkedReply(async () => { calls++; return realOpening; });
  assert.strictEqual(actual, realOpening);
  assert.equal(calls, 1, '事実を追加しない案内に余計なAPI料金を使わない');
});

test('1102_07：本物Opusの再生成に流出した作業メモは表示しない', async () => {
  assert.equal(replyHasInternalInstruction(realDraft), true);
  let calls = 0;
  await assert.rejects(() => checkedReply(async () => { calls++; return realDraft; }), /内部指示/);
  assert.equal(calls, 2, '不正な返事を通さず、再生成も1回で止める');
});

test('1102_07：案内・REMORIの希望・質問を、本人の気持ちや出来事と混同しない', () => {
  const book = createMaterialBook('fictional');
  for (const said of ['いっしょに一枚ずつ見ていこう。', 'さわって選んでくれたらうれしい。', 'ぼくも、そのお話を聞けてうれしいよ。', 'そのとき、うれしかった？', '話してくれたところを、これから動画にまとめてみるね。']) {
    assert.deepEqual(materialReplyReviewNotes(text(said), book), [], said);
  }
  for (const said of ['きみは、うれしかったんだね。', '楽しかったから残したいんだね。', '恋人と見たんだね。']) assert.ok(materialReplyReviewNotes(text(said), book).length, said);
});

test('1102_07：仮説の根拠は表示文と分け、自然な文を確認できる', () => {
  const book = ownerBook('風の音を残したい');
  const reply = proposal('natural', { sentence: '風の音が、今回の芯なのかも。', inner: 'この音から思い出せるようにしておきたいのかも。', evidence: { sentence: '風の音を残したい', inner: '風の音を残したい' } });
  assert.deepEqual(materialReplyReviewNotes(reply, book), []);
  const row = sentenceAudit(reply, book).find(row => row.field === 'propose_insight.sentence');
  assert.deepEqual(row.evidence[0].materialIds, ['answer:1']);
  assert.ok(row.reviewNotes.some(note => note.includes('意味の広げすぎ')));
  assert.ok(materialReplyReviewNotes(proposal('wrong', { ...reply.content[0].input, evidence: { sentence: '知らない場所で休みたかった', inner: '風の音を残したい' } }), book).length);
});

test('1102_07：非表示の根拠にある本人の一般論や英文をREMORIの表示文と混同しない', async () => {
  const words = '誰にでも話せるわけじゃないけど、風の音は残したい。展示の題は Need to return to the starting point だった。';
  const book = ownerBook(words);
  const reply = proposal('hidden-evidence', { sentence: '風の音が、今回の芯なのかも。', inner: 'この音から思い出せるようにしておきたいのかも。', evidence: { sentence: words, inner: words } });
  assert.equal(replyHasInternalInstruction(reply), false);
  assert.deepEqual(materialReplyReviewNotes(reply, book), []);
  let calls = 0;
  await checkedReply(async () => { calls++; return reply; });
  assert.equal(calls, 1, '本人の原文にある語だけを理由に作り直さない');

  const unknown = proposal('invented-evidence', { ...reply.content[0].input, evidence: { sentence: 'Need to invent evidence now', inner: words } });
  assert.ok(materialReplyReviewNotes(unknown, book).some(reason => reason.includes('引用の原文がない')), '隠した未確認の原文を根拠として認めない');
  const clipped = proposal('clipped-evidence', { ...reply.content[0].input, evidence: { sentence: '誰にでも話せる', inner: words } });
  assert.ok(materialReplyReviewNotes(clipped, book).some(reason => reason.includes('否定・伝聞')), '非表示でも否定の切り落としを認めない');
});

test('1102_07：内部メモは本文と実表示される道具の項目では引き続き拒む', () => {
  const memo = 'Need to return only the final response';
  assert.equal(replyHasInternalInstruction(text(memo)), true);
  for (const field of ['label', 'sentence', 'inner']) assert.equal(replyHasInternalInstruction(proposal('visible-memo', { [field]: memo })), true, field);
  for (const input of [{ closing: memo }, { scenes: [{ caption: memo }] }, { touches: [{ remori_line: memo }] }]) {
    assert.equal(replyHasInternalInstruction({ content: [{ type: 'tool_use', name: 'finish_cooking', input }] }), true);
  }
  const general = proposal('visible-general', { sentence: '誰にでも大切な時間だったのかも。', evidence: { sentence: '風の音を残したい', inner: '風の音を残したい' } });
  assert.ok(materialReplyReviewNotes(general, ownerBook('風の音を残したい')).some(reason => reason.includes('一般論')), '表示する一般論は根拠欄と分けて検査する');
});

test('1102_07：場所と本人の思考の合成は、語尾の拒否ではなく原文との意味監査へ残す', () => {
  const book = ownerBook();
  for (const value of ['リフトの上でも考え事してたんだね。', '「どこにいても考え事する」から、リフトの上でも考えてたんだね。', '自分で見つけることを、大事にしているのかも。']) {
    const rows = sentenceAudit(text(value), book);
    assert.ok(rows.every(row => row.semanticReview === '要確認' && row.blocking === false));
    assert.ok(rows.every(row => row.reviewNotes.some(note => note.includes('場所'))));
  }
});

test('1102_07：仮説は一つの引用で全ての文を承認せず、一文ずつ原文を照合する', () => {
  const book = ownerBook('風の音を残したい');
  assert.deepEqual(materialReplyReviewNotes(proposal('p'), book), []);
  const partlyGrounded = proposal('p', { inner: 'ふだんは考え事から離れたいのかも。' });
  assert.ok(materialReplyReviewNotes(partlyGrounded, book).some(reason => reason.includes('この仮説の一文')));
  const extraSentence = proposal('p', { sentence: '「風の音を残したい」なんだね。ふだんは家で落ち着けないのかも。' });
  const rows = sentenceAudit(extraSentence, book);
  assert.equal(rows.find(row => row.sentence.startsWith('ふだん')).evidence.length, 0);
  assert.ok(rows.every(row => row.semanticReview === '要確認'), '原文の一致だけで意味の合格にはしない');
  assert.deepEqual(rows.find(row => row.field === 'propose_insight.inner').evidence[0].materialIds, ['answer:1']);
});

test('1102_07：引用の否定を切り落とさず、引用内の句点で一文を壊さない', () => {
  const book = ownerBook('楽しかったわけじゃない。風の音は覚えていたい。');
  assert.ok(materialReplyReviewNotes(text('「楽しかった」なんだね。'), book).length);
  assert.deepEqual(materialReplyReviewNotes(text('「楽しかったわけじゃない」なんだね。'), book), []);
  assert.deepEqual(displaySentences('「一文目。二文目。」なんだね。ありがとう。'), ['「一文目。二文目。」なんだね。', 'ありがとう。']);
});

test('1102_07：事実を足さない相づちと締めは、言い換えや読点だけで会話を止めない', () => {
  const book = ownerBook('海が好き。');
  for (const reply of ['この時間を結んでおくね。', 'この思い出を、動画に結んでみるね。', 'うん、「海が好き。」なんだね。', 'そっか、話してくれてありがとう。']) {
    assert.deepEqual(materialReplyReviewNotes(text(reply), book), [], reply);
  }
  const finish = closing => ({ content: [{ type: 'tool_use', name: 'finish_cooking', input: { closing } }] });
  assert.deepEqual(materialReplyReviewNotes(finish('「海が好き。」この時間を結んでおくね。'), book), []);
  for (const reply of ['うん、海で休めてよかったんだね。', 'この楽しかった時間を結んでおくね。', '「海が好き。」だから、リフトの上でも海のことを考えてたんだね。']) assert.ok(sentenceAudit(text(reply), book).every(row => row.semanticReview === '要確認'), reply);
});

test('1102_07：全ての問いへ使い先を結び、受け止めと質問を混ぜない', () => {
  const reply = text('どの一枚を残したい？[[pick]][[question:pick]]');
  assert.deepEqual(materialQuestionProblems(reply, { phase: 'question' }), []);
  assert.ok(materialQuestionProblems(reply, { phase: 'receive' }).length);
  assert.deepEqual(materialQuestionProblems(text('「みどりの鬼」は、どのもののこと？[[question:deepen_detail]]'), { phase: 'receive' }), []);
  assert.ok(materialQuestionProblems(text('どの一枚を残したい？'), { phase: 'question' }).length);
  assert.ok(materialQuestionProblems(text('何をしてた？なぜ？[[question:photo]]'), { phase: 'question' }).length);
  const audit = questionAudit(reply)[0];
  assert.equal(audit.key, 'pick');
  assert.match(audit.purpose, /動画=peak、自己理解=valued/);
  assert.ok(audit.needsHumanReview, '印と実際の問いの意味の一致は実物でも確かめる');
  const stored = { content: [{ type: 'text', text: 'どの一枚を残したい？[[pick]]' }, { type: 'text', text: '[[question:pick]]' }] };
  assert.equal(questionAudit(stored)[0].shown, 'どの一枚を残したい？');
});

test('1102_07：最後の提案と同じ道具への合意だけが有効', () => {
  const first = proposal('first');
  const yes = reaction('first', '合ってる！');
  const accepted = confirmedInsight([first, yes]);
  assert.equal(accepted.sentence, first.content[0].input.sentence);
  assert.equal(accepted.toolUseId, 'first');
  assert.equal(confirmedInsight([first, reaction('unrelated', '合ってる！')]), null);
  const second = proposal('second', { sentence: '別の提案' });
  assert.equal(insightConfirmed([first, yes, second]), false);
  assert.equal(insightConfirmed([first, yes, second, reaction('first', '合ってる！')]), false);
  assert.equal(insightConfirmed([first, yes, reaction('first', '違うかな'), { role: 'user', content: '風の音は残したい。' }]), false);
  assert.equal(insightConfirmed([first, yes, second, reaction('second', '合ってる！')]), true);
});

test('1102_07：回数の上限は、材料のない仮説を必ず作る期限にしない', () => {
  const history = Array.from({ length: 8 }, () => ({ role: 'user', content: '分からない' }));
  const guide = turnGuide(history, []);
  assert.equal(materialTurnPhase(history).phase, 'finish', '素材帳のない既存会話でも、原文がなければ仮説を強制しない');
  assert.match(guide, /材料が足りなければ仮説を省いて finish_cooking/);
  assert.doesNotMatch(guide, /軽い仮説にしてください/);
});
