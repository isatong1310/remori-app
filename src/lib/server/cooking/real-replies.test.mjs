import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { loader } from '../../../../scripts/sim-kizuki/runtime.mjs';

const load = loader({ 'server-only': {} });
const { checkedReply } = await load('src/lib/server/cooking/reply-check.ts');
const { sentenceAudit } = await load('src/lib/server/cooking/dialogue-audit.ts');
const { materialTurnGuide } = await load('src/lib/server/cooking/material-dialogue.ts');
const root = new URL('../../../../video/review/1102_07/calls/', import.meta.url);
// 実行役から戻った生応答を固定。改行コードだけ正規化し、文面・道具・thinkingを改変しない。
const hashes = {
  19: '48a50cbbd320a14682e0dee114827f2b02e4bcb717051e03f42d730e13f053de',
  20: 'd746526dfb5c3bafc6bab553430767ef319b8b6d7bcd3648d268a6a36cc6f1fe',
  21: '8c340cc98c586ba1179e4ba16c0c1de1bfdf032ed1bc9ddf9d244f3c94ec67db',
  22: '1e5b7fbbc13e8f5a9357a410fcec23c4cf319e7827770929082d8bfdd7a72f00',
  23: 'a75056779758c392612fe98e7160861b7d13595398e2eb9e08983686c97a512d',
  24: 'e877e52ea10428019a3ca42cce0d37feb2291d7f3c24c4a5e77ef1e0389139fc',
  25: 'afce1d071f63e44852808bce4f3c1327e74e2e409988c1afc97ea8f3f0026cfd',
  26: 'e1ed07379297e45b75ec3b71a6bdeb7a62fd33363be2b4e831245bc4956267c1',
  27: 'a9594fe6eab8afc55b2d43db80742f54449a1957459d9e5f2cde85eaede5ecad',
  28: '16064d45667e7f8d549d08061244ff5c0dce0d25c6da504a714a7282ca20b9f8',
};
for (const [call, hash] of Object.entries(hashes)) test(`実Opus calls/${call}：生応答を表示検査へ通す`, async () => {
  const bytes = (await readFile(new URL(`${call}-response.json`, root), 'utf8')).replace(/\r\n/gu, '\n');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
  const reply = JSON.parse(bytes), original = JSON.stringify(reply);
  let attempts = 0;
  const run = () => checkedReply(async () => { attempts++; return reply; });
  if (call === '20') { await assert.rejects(run, /内部指示/); assert.equal(attempts, 2); }
  else { assert.strictEqual(await run(), reply); assert.equal(attempts, 1, '意味の推定を理由に再生成しない'); }
  assert.equal(JSON.stringify(reply), original);
  const request = JSON.parse(await readFile(new URL(`${call}-request.json`, root), 'utf8'));
  const instructionTexts = [...request.system.map(block => block.text), ...request.messages.filter(message => message.role === 'system').map(message => message.content)];
  const line = instructionTexts.flatMap(text => text.split('\n')).find(line => line.startsWith('{"note":') && line.includes('"certain":'));
  const context = JSON.parse(line);
  const book = { version: 1, memoryId: 'now', askedQuestionIds: [], items: context.certain.map(item => ({ ...item, sure: true })) };
  const rows = sentenceAudit(reply, book);
  assert.ok(rows.length > 0 && rows.every(row => row.blocking === false && row.semanticReview === '要確認'));
  if (['27', '28'].includes(call)) {
    const evidence = rows.filter(row => row.kind === 'hypothesis').flatMap(row => row.evidence);
    assert.ok(evidence.some(item => item.sources.includes('owner')));
    assert.ok(rows.every(row => !row.issues.some(issue => issue.includes('別の場所'))));
    const guide = materialTurnGuide(book, { phase: 'insight' });
    const owners = JSON.parse(guide.split('\n').at(-1));
    assert.ok(owners.length > 0 && owners.every(item => book.items.some(source => source.id === item.id && source.source === 'owner')));
  }
});

test('朝と呼ぶ根拠：記録の日本時間換算と現地の時間帯を混同しない', async () => {
  const prepLoad = loader({ 'server-only': {}, 'src/lib/server/clients.ts': { supabase: {} }, 'src/lib/server/storage.ts': { mediaStorage: {} }, 'src/lib/server/memories.ts': { listMedia() {}, signedViewUrls() {} }, 'src/lib/server/usage.ts': { logUsage() {} }, 'src/lib/server/cooking/reading.ts': { readMedia() {} } });
  const { contextText } = await prepLoad('src/lib/server/cooking/prep.ts');
  const result = contextText({ title: '架空の庭', companions: 'solo' }, [{ kind: 'photo', taken_at: '2026-11-01T00:00:00.000Z' }], { summary: '', items: [], unknowns: [] });
  assert.match(result, /9:00.*日本時間換算・現地時刻不明/);
  assert.match(result, /朝・昼・夜や日差しを時刻から言い足さない/);
});

test('自然な英語の引用を内部指示と誤認して、本人との会話を止めない', async () => {
  for (const text of [
    '看板には「Please use the other door」と書いてあったね。',
    '「I should have stayed longer」と話してくれたね。',
    '展示の題は Need to return to the starting point だったね。',
    '「Choose a photo now.」という表示を見たんだね。',
    'Please use the other door.',
    'I should have stayed longer.',
  ]) {
    for (const content of [
      [{ type: 'text', text }],
      [{ type: 'tool_use', name: 'propose_insight', input: { label: '残っている言葉', sentence: text, inner: '言葉を覚えていたんだね。' } }],
    ]) {
      const reply = { content, stop_reason: 'end_turn' };
      let attempts = 0;
      assert.strictEqual(await checkedReply(async () => { attempts++; return reply; }), reply);
      assert.equal(attempts, 1, text);
    }
  }
});

test('作業メモの構造・XML・道具出力・仮文字は引き続き表示しない', async () => {
  for (const text of [
    'Draft: 本人への返事をここに書く。',
    'Need to return only the final response',
    '<invoke>finish_cooking</invoke>',
    '{"type":"tool_use","name":"internal_action"}',
    'Pick now for keep reason.',
    '%%%', 'x', '...',
  ]) {
    let attempts = 0;
    await assert.rejects(() => checkedReply(async () => { attempts++; return { content: [{ type: 'text', text }], stop_reason: 'end_turn' }; }), /内部指示|仮文字/);
    assert.equal(attempts, 2, text);
  }
});

test('未処理の独立した選択命令だけを止め、写真選択の引用・回想・依頼は通す', async () => {
  const operations = ['Choose a photo now.', 'Pick the next image.', 'Choose another question to ask.'];
  for (const text of operations.flatMap(operation => [operation, `ありがとう。\n${operation}`])) {
    let attempts = 0;
    await assert.rejects(() => checkedReply(async () => { attempts++; return { content: [{ type: 'text', text }], stop_reason: 'end_turn' }; }), /内部指示/);
    assert.equal(attempts, 2, text);
  }
  for (const text of [
    ...operations.flatMap(operation => [`「${operation}」という表示だったね。`, `"${operation}"`, `'${operation}'`, `“\n${operation}\n”`, `「\n${operation}\n」`]),
    'I chose a photo of the garden.', 'I remember thinking I should pick another image.',
    'Please choose a photo now.', 'Could you pick an image for me?', 'Pick a photo for me, please.',
  ]) {
    let attempts = 0;
    const reply = { content: [{ type: 'text', text }], stop_reason: 'end_turn' };
    assert.strictEqual(await checkedReply(async () => { attempts++; return reply; }), reply);
    assert.equal(attempts, 1, text);
  }
});
