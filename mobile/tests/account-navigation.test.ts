import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as jsx from 'react/jsx-runtime';
import ts from 'typescript';
import { AccountDeletion } from '../src/lib/account';
import type { CallApi } from '../src/lib/api';

type Owner = { id: string; email: string };
type Element = { type: string | ((props: Record<string, unknown>) => Element); props: Record<string, unknown>; key?: string };
const first = { id: 'first', email: 'first@example.test' };
const second = { id: 'second', email: 'second@example.test' };

// 実コンポーネントと削除処理を実行し、認証・ネイティブ描画だけを差し替える。
function account({ ready = true, owner = null as Owner | null, cleanupFails = false, canGoBack = false } = {}) {
  const auth = { ready, session: owner ? { user: owner } : null, pendingSession: null as { user: Owner } | null };
  const events: string[] = [], replacements: string[] = [];
  const stores = new Map<unknown, unknown[]>();
  let active: unknown[] = [], slot = 0, failCleanup = cleanupFails;
  const useState = (initial: unknown) => {
    const values = active, index = slot++;
    if (!(index in values)) values[index] = typeof initial === 'function' ? initial() : initial;
    return [values[index], (next: unknown) => { values[index] = next; }];
  };
  const mocks: Record<string, unknown> = {
    react: { useState, useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get() },
    'react/jsx-runtime': jsx,
    'react-native': { View: 'View', Linking: { openURL: () => assert.fail('ブラウザを開かない') } },
    'expo-router': { Redirect: 'Redirect', router: { replace: (path: string) => replacements.push(path), canGoBack: () => canGoBack, back: () => events.push('back') } },
    'expo-constants': { default: { expoConfig: {} } },
    '../components/motion': { CharacterMotion: 'CharacterMotion' },
    '../components/loading': { LoadingScreen: 'LoadingScreen', LoadingGate: 'LoadingGate' },
    '../components/feedback-pressable': { Pressable: 'Pressable' },
    '../components/notification-settings': { NotificationSettings: 'NotificationSettings' },
    '../components/feedback-controls': { FeedbackControls: 'FeedbackControls' },
    '../components/journey-ui': Object.fromEntries(['Button', 'ErrorLine', 'Heading', 'Hero', 'Note', 'Pouch', 'Screen', 'Text'].map(name => [name, name])),
    '../lib/account': { AccountDeletion },
    '../lib/account-info': {},
    '../lib/account-media': { clearAccountMedia: async (id: string) => { events.push(`media:${id}`); if (failCleanup) { failCleanup = false; throw Error('端末の片付け失敗'); } } },
    '../lib/auth': { useAuth: () => ({ ...auth, signOut: async () => { events.push('signOut'); auth.session = null; } }) },
    '../lib/use-api': { useAppApi: () => (async (path: string) => { events.push(path); return { ok: true }; }) as CallApi },
    '../lib/use-action': {},
    './sign-in': { SignIn: 'SignIn' },
    './self-name': { SelfName: 'SelfName' },
    '../theme': { theme: { color: {} } },
  };
  const code = ts.transpileModule(readFileSync(new URL('../src/features/account.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {} as Record<string, (props: Record<string, unknown>) => Element>;
  runInNewContext(code, { exports, require: (name: string) => { assert.ok(name in mocks, name); return mocks[name]; } });
  const render = (fn: (props: Record<string, unknown>) => Element, props: Record<string, unknown> = {}, key: unknown = fn) => {
    active = stores.get(key) ?? []; stores.set(key, active); slot = 0;
    return fn(props);
  };
  const entry = () => render(exports.AccountDeleteEntry);
  const deletion = (element = entry()) => {
    assert.equal(typeof element.type, 'function');
    return render(element.type as (props: Record<string, unknown>) => Element, element.props, element.key);
  };
  return { auth, events, replacements, render, entry, deletion, exports };
}

test('認証復元中は待ち、未ログイン・二段階確認前は削除ページでログインを出さず開始画面へ', () => {
  const h = account({ ready: false });
  assert.equal(h.entry().type, 'LoadingScreen');
  h.auth.ready = true;
  for (const pendingSession of [null, { user: second }]) {
    h.auth.pendingSession = pendingSession;
    const entry = h.entry();
    assert.equal(entry.type, 'Redirect'); assert.equal(entry.props.href, '/');
  }
  assert.deepEqual(h.events, []);
});

test('アカウントから戻ると元の設定画面へ、直接開いた場合も設定へ戻れる', () => {
  const previous = account({ canGoBack: true });
  previous.exports.backToSettings({});
  assert.deepEqual(previous.events, ['back']);
  assert.deepEqual(previous.replacements, []);
  const direct = account();
  direct.exports.backToSettings({});
  assert.deepEqual(direct.events, []);
  assert.deepEqual(direct.replacements, ['/?tab=me']);
});

test('削除の受理後にセッションが消えても完了画面まで保ち、ボタンと戻るは開始画面へ置換', async () => {
  const h = account({ owner: first });
  const view = h.deletion(), controller = view.props.controller as AccountDeletion;
  controller.check(true); await controller.remove();
  assert.deepEqual(h.events, ['/api/account', 'media:first', 'signOut']);
  assert.equal(h.auth.session, null);
  const retained = h.deletion();
  assert.equal(retained.props.controller, controller);
  const done = h.render(h.exports.DeleteAccount, retained.props);
  assert.equal(done.type, h.exports.DeletedAccount);
  const screen = h.render(h.exports.DeletedAccount);
  const button = screen.props.footer as Element;
  assert.equal(button.props.children, 'はじめの画面へ');
  (button.props.onPress as () => void)(); (screen.props.onBack as () => void)();
  assert.deepEqual(h.replacements, ['/', '/']);
  await controller.remove(); assert.equal(h.events.filter(value => value === '/api/account').length, 1);
});

test('削除後の再マウント・再起動で完了状態を復活させず、開始画面へ戻る', async () => {
  const h = account({ owner: first });
  const controller = h.deletion().props.controller as AccountDeletion;
  controller.check(true); await controller.remove();
  const restarted = account({ owner: h.auth.session?.user ?? null });
  assert.equal(restarted.entry().type, 'Redirect');
  assert.equal(restarted.entry().props.href, '/');
  assert.deepEqual(restarted.events, []);
});

test('完了画面に別アカウントのセッションが届いても、削除確認を引き継がない', async () => {
  const h = account({ owner: first });
  const controller = h.deletion().props.controller as AccountDeletion;
  controller.check(true); await controller.remove();
  h.auth.session = { user: second };
  assert.equal(h.entry().type, 'Redirect'); assert.equal(h.entry().props.href, '/');
  assert.deepEqual(h.events, ['/api/account', 'media:first', 'signOut']);
});

test('端末の片付けだけ失敗したら完了・遷移せず、同じ人の片付けだけを再試行', async () => {
  const h = account({ owner: first, cleanupFails: true });
  const controller = h.deletion().props.controller as AccountDeletion;
  controller.check(true); await controller.remove();
  assert.equal(h.auth.session, null); assert.equal(controller.getSnapshot().done, false);
  const retained = h.deletion(); assert.equal(retained.props.controller, controller);
  const screen = h.render(h.exports.DeleteAccount, retained.props);
  assert.equal((screen.props.footer as Element).props.children, 'この端末のログインを消す');
  assert.deepEqual(h.replacements, []);
  await controller.remove();
  assert.equal(controller.getSnapshot().done, true);
  assert.deepEqual(h.events, ['/api/account', 'media:first', 'signOut', 'media:first', 'signOut']);
});

test('削除確認中に別の人へ切り替わった場合はチェックと削除処理を作り直す', () => {
  const h = account({ owner: first });
  const controller = h.deletion().props.controller as AccountDeletion;
  controller.check(true);
  h.auth.session = { user: second };
  const next = h.deletion();
  assert.equal(next.props.email, second.email);
  assert.notEqual(next.props.controller, controller);
  assert.equal((next.props.controller as AccountDeletion).getSnapshot().checked, false);
  assert.deepEqual(h.events, []);
});
