import test from 'node:test';
import assert from 'node:assert/strict';
import { loader } from '../../../../scripts/sim-kizuki/runtime.mjs';
const load = loader({});
const { createMaterialBook, addMaterial, confirmMaterial } = await load('src/lib/server/cooking/material-book.ts');
const { materialReplyReviewNotes } = await load('src/lib/server/cooking/material-honesty.ts');
const { checkedReply } = await load('src/lib/server/cooking/reply-check.ts');
const text = value => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: value }] });
const uncertain = () => addMaterial(createMaterialBook('fictional', { who: 'ナギ' }), { id: 'sound1', kind: 'sound', source: 'reading', sure: false, text: '青空のパン屋', mediaId: 'v1', from: 1, to: 2, uses: { video: ['sound'], self: [] } });

test('C3 未確認の文字・関係・気持ちの語は監査の参考に残すが、正誤の判定にしない', () => {
  const book = uncertain();
  for (const reply of ['青空のパン屋って言っていたね', '恋人のナギといたんだね', 'きみは嬉しかったんだね', 'かけがえのない時間だったんだね']) assert.ok(materialReplyReviewNotes(text(reply), book).length);
  assert.deepEqual(materialReplyReviewNotes(text('ここ、なんて言ってるか聞き取れなかった。'), book), []);
  assert.deepEqual(materialReplyReviewNotes(text('写真だと分からなかったから、教えて。'), book), []);
  const confirmed = confirmMaterial(book, 'sound1', '風車のパン屋');
  assert.deepEqual(materialReplyReviewNotes(text('「風車のパン屋」って言っていたんだね。'), confirmed), []);
});

test('仮説は本人の言葉を根拠にし、ないときは作らない', () => {
  let book = createMaterialBook('fictional');
  const proposal = { content: [{ type: 'tool_use', name: 'propose_insight', input: { label: '風車', sentence: 'きみって、もしかして「風車を見たかった」という気持ちで選んだのかも。', inner: '「風車を見たかった」という言葉を残しておきたいのかも。' } }] };
  assert.ok(materialReplyReviewNotes(proposal, book).length);
  book = addMaterial(book, { id: 'own', kind: 'words', source: 'owner', sure: true, text: '風車を見たかった', uses: { video: ['quote'], self: ['valued'] } });
  assert.deepEqual(materialReplyReviewNotes(proposal, book), []);
});

test('意味の参考メモは再生成や本人へのエラーにつながらない', async () => {
  const book = uncertain(); let calls = 0;
  const reply = text('恋人と一緒だね');
  assert.ok(materialReplyReviewNotes(reply, book).length, '参考メモは消さない。意味は実物の監査で不合格にできる');
  assert.strictEqual(await checkedReply(async () => { calls++; return reply; }), reply);
  assert.equal(calls, 1, '語の一致を根拠に追加費用や会話停止を起こさない');
});
