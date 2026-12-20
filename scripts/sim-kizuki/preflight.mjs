import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { database, loader, resultDir } from './runtime.mjs';

// 鍵もAPIも使わず、本番の読み出しで10をまたぐ連番と直後の返事を照合する。
export async function preflight() {
  const db = database();
  const load = loader({ 'server-only': {}, 'src/lib/server/clients.ts': { supabase: db } });
  const history = await load('src/lib/server/cooking/history.ts');
  const { carriedReplies } = await load('src/lib/server/cooking/carried.ts');
  const carry = { question: '歩くことと待つことに共通するのは何だろう？', sides: ['歩くこと', '待つこと'] };
  const expected = Array.from({ length: 14 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: i === 11 ? carry.question : `発言${i + 1}` }));
  for (const message of expected) await history.appendMessage('local-only', message);
  const actual = await history.loadHistory('local-only');
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected);
  assert.deepEqual(JSON.parse(JSON.stringify(carriedReplies(actual, carry))), ['発言13']);
  assert.deepEqual(db.tables.conversation_messages.map(r => r.id), Array.from({ length: 14 }, (_, i) => i + 1));
  const report = { apiCalls: 0, keyRead: false, productionDb: false, identityIds: db.tables.conversation_messages.map(r => r.id), ordered: true, immediateReply: '発言13' };
  await writeFile(`${resultDir}/round-4-order-preflight.json`, JSON.stringify(report, null, 2) + '\n');
  return report;
}
if (process.argv[1]?.endsWith('preflight.mjs')) console.log(await preflight());
