import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as settle } from 'node:timers/promises';
import { createApi } from '../src/lib/api';
import { ChatSession } from '../src/lib/chat-session';
import { CHAT_DISCONNECTED } from '../src/lib/chat';

const auth = {
  getSession: async () => ({ access_token: 'test', expires_at: 9999999999, user: { id: 'test' } }),
  refreshSession: async () => null,
  unauthorized: async () => {},
};

function fixture() {
  let source!: ReadableStreamDefaultController<Uint8Array>;
  let signal: AbortSignal | null | undefined;
  let cancelled = 0;
  const body = new ReadableStream<Uint8Array>({
    start(controller) { source = controller; },
    cancel() { cancelled++; },
  });
  const api = createApi({ auth, fetcher: async (_url, init) => {
    signal = init?.signal;
    return new Response(body, { headers: { 'Content-Type': 'application/x-ndjson' } });
  } });
  const session = new ChatSession({ api, pageId: 'page', mediaCount: 1, initial: [{ kind: 'memoreat', text: 'どんな旅？' }], finished: async () => {} });
  session.setInput('海へ行った');
  return { session, write: (text: string) => source.enqueue(new TextEncoder().encode(text)), signal: () => signal!, cancelled: () => cancelled };
}

test('会話：10秒ごとの空行で130秒を越えて待ち、返事を最後まで受け取る', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(); t.after(() => f.session.dispose());
  const sending = f.session.send(); await settle();
  for (let i = 0; i < 14; i++) {
    t.mock.timers.tick(10_000); f.write(i % 2 ? '\r\n' : '\n'); await settle();
    assert.equal(f.signal().aborted, false);
    assert.equal(f.session.getSnapshot().busy, true);
    assert.equal(f.session.getSnapshot().draft, '');
  }
  f.write('{"t":"text","v":"海で、どんな気持ちだった？"}\n{"t":"done"}\n');
  await sending;
  assert.equal(f.session.getSnapshot().error, null);
  assert.equal(f.session.getSnapshot().busy, false);
  assert.deepEqual(f.session.getSnapshot().items.at(-1), { kind: 'memoreat', text: '海で、どんな気持ちだった？' });
  t.mock.timers.tick(300_000);
  assert.equal(f.signal().aborted, false);
  assert.equal(f.cancelled(), 1);
});

test('会話：受理後に45秒何も届かなければ切断として終わる', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(); t.after(() => f.session.dispose());
  const sending = f.session.send(); await settle();
  t.mock.timers.tick(44_999); await settle();
  assert.equal(f.signal().aborted, false);
  t.mock.timers.tick(1); await sending;
  assert.equal(f.signal().aborted, true);
  assert.equal(f.cancelled(), 1);
  assert.equal(f.session.getSnapshot().busy, false);
  assert.equal(f.session.getSnapshot().error, CHAT_DISCONNECTED);
  assert.equal(f.session.getSnapshot().needsReload, true);
});

test('会話：本文の行でも45秒を数え直し、行の途中だけの受信では延ばさない', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(); t.after(() => f.session.dispose());
  const sending = f.session.send(); await settle();
  t.mock.timers.tick(30_000); f.write('{"t":"text","v":"海で、"}\n'); await settle();
  t.mock.timers.tick(44_999); f.write('{"t":"text"'); await settle();
  assert.equal(f.signal().aborted, false);
  t.mock.timers.tick(1); await sending;
  assert.equal(f.session.getSnapshot().error, CHAT_DISCONNECTED);
  assert.deepEqual(f.session.getSnapshot().items.at(-1), { kind: 'memoreat', text: '海で、' });
});

test('会話：空行が届き続けても全体の300秒で打ち切る', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(); t.after(() => f.session.dispose());
  const sending = f.session.send(); await settle();
  for (let i = 0; i < 29; i++) {
    t.mock.timers.tick(10_000); f.write('\n'); await settle();
    assert.equal(f.signal().aborted, false);
  }
  t.mock.timers.tick(9_999); await settle();
  assert.equal(f.signal().aborted, false);
  t.mock.timers.tick(1); await sending;
  assert.equal(f.signal().aborted, true);
  assert.equal(f.cancelled(), 1);
  assert.equal(f.session.getSnapshot().error, CHAT_DISCONNECTED);
});

test('会話：画面を閉じると無受信の読み込みも取り消し、画面を更新しない', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture();
  const sending = f.session.send(); await settle();
  const before = f.session.getSnapshot(); f.session.dispose(); await sending;
  t.mock.timers.tick(300_000);
  assert.equal(f.cancelled(), 1);
  assert.equal(f.session.getSnapshot(), before);
});

for (const [stream, timeoutMs, limit] of [[true, 300_000, 45_000], [false, undefined, 20_000], [false, 300_000, 180_000]] as const) {
  test(`応答前：${stream ? '会話は45秒' : `通常APIは${limit / 1000}秒`}で中断する`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let signal: AbortSignal | null | undefined;
    const api = createApi({ auth, fetcher: async (_url, init) => {
      signal = init?.signal;
      return new Promise((_resolve, reject) => signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true }));
    } });
    const pending = assert.rejects(api('/api/p/page/chat', {
      timeoutMs,
      ...(stream ? { stream: { idleTimeoutMs: 45_000, accepted: () => assert.fail('受理しない'), event: () => assert.fail('表示しない') } } : {}),
    }), stream ? TypeError : { status: 0 });
    await settle(); t.mock.timers.tick(limit - 1); await settle();
    assert.equal(signal!.aborted, false);
    t.mock.timers.tick(1); await pending;
    assert.equal(signal!.aborted, true);
  });
}
