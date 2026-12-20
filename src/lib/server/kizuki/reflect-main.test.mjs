import test from 'node:test';
import assert from 'node:assert/strict';
import { database, loader } from '../../../../scripts/sim-kizuki/runtime.mjs';

// 本番処理を動かし、AI・DB・認証だけを差し替える。外部通信と課金はしない。
function harness(replies = []) {
  const db = database(), calls = [], signed = [];
  let opened = true, locked = false;
  const read = loader({
    'server-only': {},
    'src/lib/server/clients.ts': { supabase: db, MODEL: 'mock', MODELS: {}, anthropic: { beta: { messages: { stream: input => {
      calls.push(input);
      return { finalMessage: async () => { const content = replies.shift(); assert.ok(content, '予定外のAI呼び出し'); return { content, stop_reason: 'end_turn', usage: {} }; } };
    } } } } },
    'src/lib/server/usage.ts': { logUsage: async () => {} },
    'src/lib/server/limits.ts': { aiLimitReached: async () => null, AI_LIMIT_MESSAGES: {} },
    'src/lib/server/locks.ts': { acquireLock: async () => { if (locked) return null; locked = true; return 'mock'; }, releaseLock: async () => { locked = false; } },
    'src/lib/server/log.ts': { logError: (...args) => { throw Error(JSON.stringify(args)); } },
    'src/lib/server/owners.ts': { getSelfName: async () => null },
    'src/lib/server/cooking/hypothesis-note.ts': { loadHypothesisNote: async () => null },
    'src/lib/server/book-summary.ts': { relatedBookText: async () => '' },
    'src/lib/server/auth.ts': { currentUser: async () => ({ id: 'owner' }) },
    'src/lib/server/remori.ts': { openedFromRemori: async () => opened },
    'src/lib/server/api.ts': { jsonError: (status, error) => Response.json({ error }, { status }), parseBody: async (request, schema) => schema.safeParse(await request.json()) },
    'src/lib/server/memories.ts': { signedViewUrls: async paths => { signed.push(...paths); return new Map(paths.map(path => [path, `https://example.test/signed/${path}`])); } },
  });
  const talk = { id: '00000000-0000-4000-8000-000000000001', owner_id: 'owner', about_memory_id: 'trip', phase: 'metaphor', seed: { shape: 'plan', aboutId: 'trip', material: [], previous: null, avoid: [] }, state: { invite: 'これまでの旅を、いっしょに見てみよう。', turns: {}, total: 0, heard: [] }, messages: [], updated_at: '2026-10-01', created_at: '2026-10-01' };
  db.tables.kizuki_talks = [talk];
  return { db, calls, signed, read, talk, lock: () => { opened = false; } };
}
const words = '上手く馴染めていないんだと思う';
const user = text => ({ role: 'user', content: [{ type: 'text', text }] });
const step = { type: 'tool_use', id: 'step1', name: 'next_step', input: { to: 'bridge', heard: words } };
const assistant = content => ({ role: 'assistant', content });
const text = text => ({ type: 'text', text });

test('段階移動だけの返事も同じPOSTで言葉まで続け、発言と送信IDは1つだけ', async () => {
  const h = harness([[step], [text('その旅では、どんな気持ちだった？')]]);
  const route = await h.read('src/app/api/talk/route.ts');
  const body = { kind: 'message', talkId: h.talk.id, clientId: '00000000-0000-4000-8000-000000000002', text: words };
  const request = () => new Request('http://localhost/api/talk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const response = await route.POST(request());
  const events = (await response.text()).trim().split('\n').filter(Boolean).map(JSON.parse);
  assert.equal(events.some(event => event.t === 'error'), false);
  assert.match(events.filter(event => event.t === 'text').map(event => event.v).join(''), /どんな気持ち/);
  assert.equal(h.calls.length, 2); assert.equal(h.talk.state.total, 1); assert.deepEqual(h.talk.state.clientIds, [body.clientId]);
  const talk = await h.read('src/lib/server/kizuki/talk.ts');
  assert.deepEqual(talk.talkLines(h.talk.messages).own, [words]);
  assert.equal(talk.talkItems(h.talk).filter(item => item.kind === 'me').length, 1);
  const again = await route.POST(request());
  assert.equal((await again.json()).duplicate, true); assert.equal(h.calls.length, 2);
});
test('内部処理の続きも言葉なしなら成功にせず、未記録の発言として再確認できる', async () => {
  const h = harness([[step], [step]]), route = await h.read('src/app/api/talk/route.ts');
  const response = await route.POST(new Request('http://localhost/api/talk', { method: 'POST', body: JSON.stringify({ kind: 'message', talkId: h.talk.id, text: words }) }));
  assert.match(await response.text(), /"t":"error"/); assert.equal(h.talk.messages.length, 0); assert.equal(h.talk.state.total, 0);
});
test('旧履歴の無言の段階移動をはさんだ重複だけまとめ、原文と会話後の同じ言葉を守る', async () => {
  const h = harness(), talk = await h.read('src/lib/server/kizuki/talk.ts');
  h.talk.messages = [user(words), assistant([step]), { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'step1', content: words }] }, assistant([text('聞かせてくれてありがとう。')]), user(words)];
  const original = JSON.stringify(h.talk.messages);
  assert.equal(talk.talkItems(h.talk).filter(item => item.kind === 'me').length, 2);
  assert.deepEqual(talk.talkLines(h.talk.messages).own, [words, words]);
  assert.equal(JSON.stringify(h.talk.messages), original);
});
test('糸の写真は本人の旅だけ。動画を除き、目次と同じ撮影日時順で署名する', async () => {
  const h = harness();
  h.db.tables.memories = [
    { id: 'a', owner_id: 'owner', media: [{ kind: 'video', storage_path: 'video', taken_at: '2026-01-01' }, { kind: 'photo', storage_path: 'later', taken_at: null }, { kind: 'photo', storage_path: 'first', taken_at: '2026-02-01' }] },
    { id: 'b', owner_id: 'other', media: [{ kind: 'photo', storage_path: 'private', taken_at: '2026-01-01' }] },
    { id: 'c', owner_id: 'owner', media: [{ kind: 'photo', storage_path: 'heavy', taken_at: '2026-01-01' }] },
  ];
  const { threadPhotos } = await h.read('src/lib/server/kizuki/thread-photos.ts');
  const trips = await threadPhotos('owner', [{ id: 'a', heavy: false }, { id: 'b', heavy: false }, { id: 'c', heavy: true }]);
  assert.deepEqual(h.signed, ['first']); assert.equal(trips[0].photo, 'https://example.test/signed/first');
  assert.equal(trips[1].photo, null); assert.equal(trips[2].photo, null);
});
