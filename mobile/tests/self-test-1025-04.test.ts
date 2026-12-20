import test from 'node:test';
import assert from 'node:assert/strict';
import { ChatSession } from '../src/lib/chat-session';
import type { ChatItem } from '../src/lib/chat';
import type { CallApi } from '../src/lib/api';

// 閉じる操作と、すでにキューに入ったボタン操作が入れ違う場合を再現する。
for (const action of ['send', 'pick', 'wrap', 'react', 'reload'] as const) {
  test(`閉じた会話から遅れて来る${action}は通信しない`, async t => {
    let calls = 0;
    const items: ChatItem[] = action === 'react'
      ? [{ kind: 'insight', id: 'i', label: '旅', sentence: '仮説', reaction: null }]
      : [{ kind: 'me', text: '海' }, { kind: 'me', text: '風' }, { kind: 'me', text: '友達' }, { kind: 'memoreat', text: 'どの場面？[[pick]]' }];
    const session = new ChatSession({ api: (async () => { calls++; throw Error('閉じた画面の通信'); }) as CallApi, pageId: 'p', mediaCount: 1, initial: items, finished: async () => {} });
    t.after(() => session.dispose());
    session.setInput('海を眺めた');
    session.dispose();
    if (action === 'pick') await session.pick(1);
    else if (action === 'react') await session.react('i', 'yes', '');
    else await session[action]();
    assert.equal(calls, 0);
    session.dispose();
  });
}

test('終了前に送った通信の遅い返事・完了通知も画面を動かさない', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finish = 0, calls = 0, release!: () => void;
  let pending: Parameters<CallApi>[1];
  const api = (async (_path, options) => {
    calls++; pending = options;
    await new Promise<void>(resolve => { release = resolve; });
  }) as CallApi;
  const session = new ChatSession({ api, pageId: 'p', mediaCount: 1, initial: [{ kind: 'memoreat', text: 'どんな旅？' }], finished: async () => { finish++; } });
  t.after(() => session.dispose());
  session.setInput('海を眺めた');
  const sending = session.send();
  await session.send();
  assert.equal(calls, 1);
  const before = session.getSnapshot();
  session.dispose();
  assert.equal(pending?.signal?.aborted, true);
  pending?.stream?.accepted();
  pending?.stream?.event({ t: 'text', v: '遅れた返事' });
  pending?.stream?.event({ t: 'finished' });
  release(); await sending;
  t.mock.timers.tick(300_000);
  assert.equal(session.getSnapshot(), before);
  assert.equal(finish, 0);
  assert.equal(calls, 1);
});

test('閉じた会話を再び有効にしたら、通常の操作は再開できる', async t => {
  let calls = 0;
  const api = (async (_path, options) => {
    calls++;
    options?.stream?.accepted();
    options?.stream?.event({ t: 'text', v: '何が心に残った？' });
  }) as CallApi;
  const session = new ChatSession({ api, pageId: 'p', mediaCount: 1, initial: [{ kind: 'memoreat', text: 'どんな旅？' }], finished: async () => {} });
  t.after(() => session.dispose());
  session.dispose(); await session.send(); assert.equal(calls, 0);
  session.activate(); session.setInput('海を眺めた'); await session.send();
  assert.equal(calls, 1);
  assert.equal(session.getSnapshot().busy, false);
  assert.deepEqual(session.getSnapshot().items.at(-1), { kind: 'memoreat', text: '何が心に残った？' });
});
