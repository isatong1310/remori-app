import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as settle } from 'node:timers/promises';
import { ApiError, createApi, type CallApi } from '../src/lib/api';
import { ChatSession } from '../src/lib/chat-session';

type Timer = ReturnType<typeof setTimeout>;
class Clock {
  private now = 0;
  private timers = new Map<Timer, { at: number; action: () => void }>();
  set = (action: () => void, ms: number) => {
    const timer = {} as Timer;
    this.timers.set(timer, { at: this.now + ms, action });
    return timer;
  };
  clear = (timer: Timer) => { this.timers.delete(timer); };
  advance(ms: number) {
    this.now += ms;
    for (const [timer, task] of this.timers) {
      if (task.at <= this.now) { this.timers.delete(timer); task.action(); }
    }
  }
  get pending() { return this.timers.size; }
}
function sessionWith(api: CallApi, clock = new Clock()) {
  return new ChatSession({ api, clock, pageId: 'page1', mediaCount: 10, initial: [], finished: async () => {} });
}
function reply(options: Parameters<CallApi>[1]) {
  options!.stream!.accepted();
  options!.stream!.event({ t: 'text', v: 'おかえり。' });
  options!.stream!.event({ t: 'done' });
}
const photoError = '写真を、うまく見られなかったみたい。ページを開き直してね。';

for (const [label, error] of [
  ['通信切断', new ApiError('offline', 0)],
  ['502', new ApiError('gateway', 502)],
  ['504', new ApiError('timeout', 504)],
  ['fetch失敗', new TypeError('Network request failed')],
  ['時間切れ', new DOMException('Aborted', 'AbortError')],
  ['TimeoutError', new DOMException('Timed out', 'TimeoutError')],
] as const) {
  test(`写真準備：${label}は3秒後に1回だけ再送し、2回目の成功から会話を始める`, async () => {
    const clock = new Clock(), calls: string[] = [];
    let complete!: () => void;
    const gate = new Promise<void>(resolve => { complete = resolve; });
    const session = sessionWith((async (path, options) => {
      calls.push(path);
      if (path.endsWith('/prep')) {
        assert.equal(options?.method, 'POST');
        assert.deepEqual(options?.body, {});
        assert.equal(options?.timeoutMs, 130_000);
        assert.equal(options?.signal?.aborted, false);
        if (calls.length === 1) throw error;
        await gate; return { ok: true };
      }
      reply(options);
    }) as CallApi, clock);
    const pending = session.start();
    await settle();
    assert.equal(session.getSnapshot().preparing, true);
    assert.equal(session.getSnapshot().error, null);
    await session.start(); await session.send(); await session.reload();
    clock.advance(2999); await settle();
    assert.equal(calls.length, 1);
    clock.advance(1); await settle();
    assert.equal(calls.length, 2);
    assert.equal(session.getSnapshot().preparing, true);
    assert.equal(session.getSnapshot().error, null);
    complete(); await pending;
    assert.deepEqual(calls, ['/api/p/page1/prep', '/api/p/page1/prep', '/api/p/page1/chat']);
    assert.deepEqual(session.getSnapshot().items, [{ kind: 'memoreat', text: 'おかえり。' }]);
    assert.equal(session.getSnapshot().preparing, false);
    assert.equal(session.getSnapshot().error, null);
    assert.equal(clock.pending, 0);
    session.dispose();
  });
}

for (const status of [0, 502, 504]) {
  test(`写真準備：2回とも${status}なら既存の写真エラーを出し、3回目と会話は送らない`, async () => {
    const clock = new Clock(); let calls = 0;
    const session = sessionWith((async path => {
      assert.ok(path.endsWith('/prep')); calls++; throw new ApiError('temporary', status);
    }) as CallApi, clock);
    const pending = session.start(); await settle();
    clock.advance(3000); await pending; clock.advance(60000); await settle();
    assert.equal(calls, 2);
    assert.equal(session.getSnapshot().error, photoError);
    assert.equal(session.getSnapshot().preparing, false);
    assert.equal(clock.pending, 0);
    session.dispose();
  });
}

for (const status of [401, 403, 409, 400, 404, 429, 500, 200]) {
  test(`写真準備：${status}は自動再送せず元のエラーを保つ`, async () => {
    const clock = new Clock(); let calls = 0;
    const session = sessionWith((async () => { calls++; throw new ApiError('元のエラー', status); }) as CallApi, clock);
    await session.start(); clock.advance(3000); await settle();
    assert.equal(calls, 1);
    assert.equal(clock.pending, 0);
    assert.equal(session.getSnapshot().preparing, false);
    assert.equal(session.getSnapshot().error, '元のエラー');
    session.dispose();
  });
}

test('写真準備：2回目でログイン切れになっても3回目は送らない', async () => {
  const clock = new Clock(); let calls = 0;
  const session = sessionWith((async () => { throw ++calls === 1 ? new ApiError('gateway', 502) : new ApiError('先にログインしてね', 401); }) as CallApi, clock);
  const pending = session.start(); await settle(); clock.advance(3000); await pending;
  assert.equal(calls, 2); assert.equal(session.getSnapshot().error, '先にログインしてね');
  assert.equal(clock.pending, 0); session.dispose();
});

test('写真準備：再送待ちで画面を閉じるとタイマーを取り消して処理を終える', async () => {
  const clock = new Clock(); let calls = 0; let signal: AbortSignal | undefined;
  const session = sessionWith((async (_path, options) => { calls++; signal = options?.signal; throw new ApiError('offline', 0); }) as CallApi, clock);
  const pending = session.start(); await settle();
  assert.equal(clock.pending, 2);
  const before = session.getSnapshot(); session.dispose(); await pending;
  assert.equal(signal?.aborted, true); assert.equal(clock.pending, 0);
  clock.advance(3000); await session.start();
  assert.equal(calls, 1); assert.equal(session.getSnapshot(), before);
});

test('写真準備：閉じた画面の遅い失敗では再送を予約しない', async () => {
  const clock = new Clock(); let fail!: (error: unknown) => void; let calls = 0;
  const session = sessionWith((async () => { calls++; return new Promise((_resolve, reject) => { fail = reject; }); }) as CallApi, clock);
  const pending = session.start(); session.dispose(); fail(new ApiError('gateway', 502)); await pending;
  clock.advance(3000); assert.equal(calls, 1); assert.equal(clock.pending, 0);
});

test('写真準備：再表示した画面に前の待機・遅い成功を引き継がない', async () => {
  const clock = new Clock(), calls: string[] = []; let complete!: () => void;
  const gate = new Promise<void>(resolve => { complete = resolve; });
  const session = sessionWith((async (path, options) => {
    calls.push(path);
    if (path.endsWith('/chat')) { reply(options); return; }
    if (calls.length === 1) throw new ApiError('gateway', 502);
    if (calls.length === 2) await gate;
    return { ok: true };
  }) as CallApi, clock);
  const old = session.start(); await settle(); clock.advance(3000); await settle();
  session.dispose(); session.activate(); await session.start(); complete(); await old;
  assert.deepEqual(calls, ['/api/p/page1/prep', '/api/p/page1/prep', '/api/p/page1/prep', '/api/p/page1/chat']);
  assert.equal(session.getSnapshot().items.length, 1); assert.equal(clock.pending, 0); session.dispose();
});

test('写真準備が成功しても、その後の会話POSTは自動でやり直さない', async () => {
  const clock = new Clock(), calls: string[] = [];
  const session = sessionWith((async path => {
    calls.push(path); if (path.endsWith('/prep')) return { ok: true }; throw new ApiError('gateway', 502);
  }) as CallApi, clock);
  await session.start(); clock.advance(60000);
  assert.deepEqual(calls, ['/api/p/page1/prep', '/api/p/page1/chat']);
  assert.equal(session.getSnapshot().needsReload, true); assert.equal(clock.pending, 0); session.dispose();
});

for (const failure of ['network', 'timeout', 'body', '502', '504']) {
  test(`写真準備：実際のAPI層の${failure}から2回目の成功まで確認`, async () => {
    const clock = new Clock(), paths: string[] = []; let preps = 0;
    const api = createApi({
      base: 'https://mock.invalid',
      auth: { getSession: async () => ({ access_token: 'test', expires_at: 9999999999, user: { id: 'test' } }), refreshSession: async () => null, unauthorized: async () => {} },
      fetcher: async (input, init) => {
        const path = new URL(String(input)).pathname; paths.push(path);
        if (path.endsWith('/chat')) return new Response('{"t":"text","v":"おかえり。"}\n{"t":"done"}\n', { headers: { 'Content-Type': 'application/x-ndjson' } });
        if (++preps > 1) return Response.json({ ok: true });
        if (failure === 'network') throw new TypeError('Network request failed');
        if (failure === 'timeout') return new Promise((_resolve, reject) => { init!.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true }); });
        if (failure === 'body') return new Response(new ReadableStream({ start(controller) { controller.error(new TypeError('Connection reset')); } }));
        return new Response('Gateway error', { status: Number(failure) });
      },
    });
    const call: CallApi = (path, options) => api(path, { ...options, ...(failure === 'timeout' ? { timeoutMs: 1 } : {}) });
    const session = sessionWith(call, clock);
    const pending = session.start();
    // API層の本物の1msタイマーを待つ。3秒の再送待ちは仮想時計で進める。
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(clock.pending, 2);
    assert.equal(session.getSnapshot().preparing, true);
    clock.advance(3000); await pending;
    assert.deepEqual(paths, ['/api/p/page1/prep', '/api/p/page1/prep', '/api/p/page1/chat']);
    assert.equal(session.getSnapshot().error, null);
    assert.equal(session.getSnapshot().items.length, 1); session.dispose();
  });
}

for (const status of [401, 403, 409]) {
  test(`写真準備：${status}の本文が時間切れになっても通信エラーとして再送しない`, async () => {
    const clock = new Clock(); let calls = 0, unauthorized = 0;
    const api = createApi({
      base: 'https://mock.invalid',
      auth: { getSession: async () => ({ access_token: 'test', expires_at: 9999999999, user: { id: 'test' } }), refreshSession: async () => null, unauthorized: async () => { unauthorized++; } },
      fetcher: async (_input, init) => {
        calls++;
        return new Response(new ReadableStream({ start(controller) {
          init!.signal!.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')), { once: true });
        } }), { status });
      },
    });
    const call: CallApi = (path, options) => api(path, { ...options, timeoutMs: 1 });
    const session = sessionWith(call, clock);
    await session.start(); clock.advance(3000);
    assert.equal(calls, 1); assert.equal(clock.pending, 0);
    assert.equal(unauthorized, status === 401 ? 1 : 0);
    assert.equal(session.getSnapshot().preparing, false);
    assert.notEqual(session.getSnapshot().error, photoError);
    session.dispose();
  });
}

test('写真準備：503は5秒ごとに呼び直し、成功するまで考え中を保つ', async () => {
  const clock = new Clock(), calls: string[] = []; let attempts = 0;
  const session = sessionWith((async (path, options) => {
    calls.push(path);
    if (path.endsWith('/prep')) {
      if (++attempts < 3) throw new ApiError('まだ写真を見ているよ…', 503);
      return { ok: true };
    }
    reply(options);
  }) as CallApi, clock);
  const pending = session.start(); await settle();
  for (let i = 0; i < 2; i++) {
    assert.equal(session.getSnapshot().preparing, true);
    assert.equal(session.getSnapshot().error, null);
    await session.start(); await session.send(); await session.reload();
    clock.advance(4999); await settle(); assert.equal(attempts, i + 1);
    clock.advance(1); await settle(); assert.equal(attempts, i + 2);
  }
  await pending;
  assert.deepEqual(calls, ['/api/p/page1/prep', '/api/p/page1/prep', '/api/p/page1/prep', '/api/p/page1/chat']);
  assert.equal(session.getSnapshot().preparing, false);
  assert.equal(session.getSnapshot().error, null);
  assert.equal(clock.pending, 0); session.dispose();
});

test('写真準備：503が続くと待ち時間込みの3分で止まり、既存の写真エラーを出す', async () => {
  const clock = new Clock(); let calls = 0;
  const session = sessionWith((async path => {
    assert.ok(path.endsWith('/prep')); calls++;
    throw new ApiError('まだ写真を見ているよ…', 503);
  }) as CallApi, clock);
  const pending = session.start(); await settle();
  for (let i = 0; i < 35; i++) { clock.advance(5000); await settle(); }
  assert.equal(calls, 36);
  clock.advance(4999); await settle();
  assert.equal(session.getSnapshot().preparing, true);
  assert.equal(session.getSnapshot().error, null);
  clock.advance(1); await pending;
  assert.equal(session.getSnapshot().preparing, false);
  assert.equal(session.getSnapshot().error, photoError);
  assert.equal(clock.pending, 0);
  clock.advance(60_000); await settle(); assert.equal(calls, 36); session.dispose();
});

test('写真準備：3分の期限は通信待ちも止め、遅い成功から会話を始めない', async () => {
  const clock = new Clock(); let calls = 0, complete!: () => void;
  let signal: AbortSignal | undefined;
  const session = sessionWith((async (path, options) => {
    assert.ok(path.endsWith('/prep')); signal = options?.signal;
    if (++calls === 1) throw new ApiError('まだ写真を見ているよ…', 503);
    await new Promise<void>(resolve => { complete = resolve; });
    return { ok: true };
  }) as CallApi, clock);
  const pending = session.start(); await settle(); clock.advance(5000); await settle();
  clock.advance(174_999); await settle(); assert.equal(signal?.aborted, false);
  clock.advance(1); await pending;
  assert.equal(signal?.aborted, true);
  assert.equal(session.getSnapshot().error, photoError);
  assert.equal(session.getSnapshot().preparing, false);
  assert.equal(clock.pending, 0);
  complete(); await settle(); assert.equal(calls, 2); session.dispose();
});

for (const status of [401, 403, 409, 429]) {
  test(`写真準備：503を待った後の${status}も再送せず元の言葉を保つ`, async () => {
    const clock = new Clock(); let calls = 0;
    const session = sessionWith((async () => {
      throw ++calls === 1 ? new ApiError('まだ写真を見ているよ…', 503) : new ApiError('元のエラー', status);
    }) as CallApi, clock);
    const pending = session.start(); await settle(); clock.advance(5000); await pending;
    clock.advance(180_000); await settle();
    assert.equal(calls, 2); assert.equal(session.getSnapshot().error, '元のエラー');
    assert.equal(clock.pending, 0); session.dispose();
  });
}

test('写真準備：503の前後でも通信エラーの再試行は合計1回に限る', async () => {
  const clock = new Clock(); let calls = 0;
  const errors = [503, 502, 503, 504];
  const session = sessionWith((async path => {
    assert.ok(path.endsWith('/prep')); throw new ApiError('一時的な失敗', errors[calls++]);
  }) as CallApi, clock);
  const pending = session.start(); await settle();
  for (const delay of [5000, 3000, 5000]) { clock.advance(delay); await settle(); }
  await pending;
  assert.equal(calls, 4); assert.equal(session.getSnapshot().error, photoError);
  assert.equal(clock.pending, 0); session.dispose();
});

test('写真準備：通信エラーの再試行後に503になっても、準備完了を待てる', async () => {
  const clock = new Clock(); let calls = 0;
  const session = sessionWith((async (path, options) => {
    if (path.endsWith('/chat')) { reply(options); return; }
    calls++;
    if (calls === 1) throw new ApiError('通信エラー', 0);
    if (calls === 2) throw new ApiError('まだ写真を見ているよ…', 503);
    return { ok: true };
  }) as CallApi, clock);
  const pending = session.start(); await settle();
  clock.advance(3000); await settle(); clock.advance(5000); await pending;
  assert.equal(calls, 3); assert.equal(session.getSnapshot().error, null);
  assert.equal(session.getSnapshot().items.length, 1);
  assert.equal(clock.pending, 0); session.dispose();
});

test('写真準備：503の再送待ちで閉じると、期限と待機を取り消す', async () => {
  const clock = new Clock(); let calls = 0;
  const session = sessionWith((async () => { calls++; throw new ApiError('待ってね', 503); }) as CallApi, clock);
  const pending = session.start(); await settle();
  const before = session.getSnapshot(); session.dispose(); await pending;
  clock.advance(180_000); await settle();
  assert.equal(clock.pending, 0); assert.equal(calls, 1);
  assert.equal(session.getSnapshot(), before);
});

test('写真準備：成功したら3分の期限を外し、次の会話を中断しない', async () => {
  const clock = new Clock(); let complete!: () => void, signal: AbortSignal | undefined;
  const session = sessionWith((async (path, options) => {
    if (path.endsWith('/prep')) return { ok: true };
    signal = options?.signal;
    await new Promise<void>(resolve => { complete = resolve; }); reply(options);
  }) as CallApi, clock);
  const pending = session.start(); await settle();
  clock.advance(180_000); await settle();
  assert.equal(signal?.aborted, false); assert.equal(session.getSnapshot().error, null);
  complete(); await pending; assert.equal(clock.pending, 0); session.dispose();
});

test('写真準備：APIが45秒待って503を返す場合も、通信と5秒待機の合計3分で止まる', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0, aborted = false;
  const api = createApi({
    auth: { getSession: async () => ({ access_token: 'test', expires_at: 9999999999, user: { id: 'test' } }), refreshSession: async () => null, unauthorized: async () => {} },
    fetcher: async (_input, init) => {
      calls++;
      return new Promise((resolve, reject) => {
        const onAbort = () => { clearTimeout(timer); aborted = true; reject(new DOMException('Aborted', 'AbortError')); };
        const timer = setTimeout(() => {
          init!.signal!.removeEventListener('abort', onAbort);
          resolve(Response.json({ error: 'まだ写真を見ているよ…' }, { status: 503 }));
        }, 45_000);
        init!.signal!.addEventListener('abort', onAbort, { once: true });
      });
    },
  });
  const session = new ChatSession({ api, pageId: 'page1', mediaCount: 1, initial: [], finished: async () => {} });
  t.after(() => session.dispose());
  const pending = session.start(); await settle();
  for (let i = 0; i < 3; i++) {
    t.mock.timers.tick(45_000); await settle();
    assert.equal(session.getSnapshot().preparing, true); assert.equal(session.getSnapshot().error, null);
    t.mock.timers.tick(4999); await settle(); assert.equal(calls, i + 1);
    t.mock.timers.tick(1); await settle(); assert.equal(calls, i + 2);
  }
  t.mock.timers.tick(29_999); await settle(); assert.equal(aborted, false);
  t.mock.timers.tick(1); await pending;
  assert.equal(aborted, true); assert.equal(calls, 4);
  assert.equal(session.getSnapshot().error, photoError);
  assert.equal(session.getSnapshot().preparing, false);
});
