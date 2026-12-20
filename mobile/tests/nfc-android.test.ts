import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { AndroidNavigationGuard } from '../src/lib/android-navigation';
import * as tags from '../src/lib/tag-url';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
function harness(pause?: 'supported' | 'start' | 'enabled' | 'register' | 'unregister', enabled = true, supported = true) {
  const reached = deferred<void>(), resume = deferred<void>();
  let ready = deferred<void>();
  const navigation = new AndroidNavigationGuard();
  const events = new Map<string, ((event: unknown) => void) | null>();
  const calls: string[] = [];
  let options: Record<string, unknown> = {};
  async function step(name: string) {
    calls.push(name);
    if (pause === name) { reached.resolve(); await resume.promise; }
  }
  const native = {
    isSupported: async () => { await step('supported'); return supported; },
    start: () => step('start'),
    isEnabled: async () => { await step('enabled'); return enabled; },
    setEventListener: (name: string, fn: ((event: unknown) => void) | null) => events.set(name, fn),
    registerTagEvent: async (value: Record<string, unknown>) => { options = value; await step('register'); const completed = ready; ready = deferred<void>(); completed.resolve(); },
    unregisterTagEvent: () => step('unregister'),
  };
  const exports = {} as typeof import('../src/lib/nfc.android');
  const source = readFileSync(new URL('../src/lib/nfc.android.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mocks: Record<string, unknown> = {
    'react-native-nfc-manager': { __esModule: true, default: native, NfcEvents: { DiscoverTag: 'tag', StateChanged: 'state' }, NfcTech: { Ndef: 'Ndef' },
      NfcAdapter: { FLAG_READER_NFC_A: 1, FLAG_READER_NFC_B: 2, FLAG_READER_NFC_F: 4, FLAG_READER_NFC_V: 8 },
      NfcError: { UserCancel: class extends Error {}, NfcErrorBase: class extends Error {} } },
    './android-navigation': { androidNavigation: navigation }, './tag-url': tags,
  };
  runInNewContext(code, { exports, require: (name: string) => { assert.ok(name in mocks, name); return mocks[name]; } });
  const emit = (name: string, event: unknown) => events.get(name)?.(event);
  const tag = (path = 'remori.jp/p/page-1') => emit('tag', { ndefMessage: [{ tnf: 1, type: [85], payload: [4, ...Buffer.from(path)] }] });
  const clean = () => {
    assert.equal(navigation.ignores({ kind: 'page', id: 'next' }), false);
    assert.ok([...events.values()].every(value => value === null));
  };
  return { scan: exports.scanTag, calls, navigation, get ready() { return ready.promise; }, reached: reached.promise, resume: () => resume.resolve(), options: () => options, tag, emit, clean };
}

test('Reader ModeのNDEFを1回だけ受け取り、読取中の別リンクと二重開始を止める', { timeout: 1000 }, async () => {
  const h = harness();
  const read = h.scan(new AbortController().signal);
  assert.equal(h.navigation.ignores({ kind: 'page', id: 'other' }), true);
  assert.equal(await h.scan(new AbortController().signal), null);
  await h.ready;
  assert.equal(h.options().isReaderModeEnabled, true);
  assert.equal(h.options().readerModeFlags, 15);
  h.tag(); h.tag('remori.jp/r/other');
  assert.deepEqual(await read, { kind: 'page', id: 'page-1' });
  assert.equal(h.calls.filter(call => call === 'register').length, 1);
  assert.equal(h.calls.filter(call => call === 'unregister').length, 1);
  h.clean();
});

test('準備のどのawait中でやめても、遅い登録を解除し次のスキャンを始められる', { timeout: 1000 }, async () => {
  for (const phase of ['supported', 'start', 'enabled', 'register'] as const) {
    const h = harness(phase), controller = new AbortController();
    const read = h.scan(controller.signal);
    await h.reached;
    controller.abort(); h.resume();
    assert.equal(await read, null, phase);
    assert.equal(h.calls.includes('unregister'), phase === 'register');
    h.clean();
    const next = h.scan(new AbortController().signal);
    await h.ready; h.tag();
    assert.deepEqual(await next, { kind: 'page', id: 'page-1' });
    h.clean();
  }
});

test('読取待ちの取消と解除待ちの間に来たタグで遷移・次の登録を起こさない', { timeout: 1000 }, async () => {
  const h = harness('unregister'), controller = new AbortController();
  const read = h.scan(controller.signal);
  await h.ready; controller.abort();
  await h.reached; h.tag();
  assert.equal(await h.scan(new AbortController().signal), null);
  assert.equal(h.navigation.ignores({ kind: 'remori', id: 'other' }), true);
  h.resume(); assert.equal(await read, null); h.clean();
});

test('非対応・NFCオフは登録せず既存の案内を返す', async () => {
  for (const [enabled, supported, message] of [
    [true, false, 'このスマホでは、タッチして開けないみたい。'],
    [false, true, 'タッチして開く設定を、確かめてね。'],
  ] as const) {
    const h = harness(undefined, enabled, supported);
    await assert.rejects(h.scan(new AbortController().signal), { message });
    assert.equal(h.calls.includes('register'), false); h.clean();
  }
});

test('読取中にNFCをオフにした場合と無効なタグでも、案内を返して読取を解除する', { timeout: 1000 }, async () => {
  for (const off of [true, false]) {
    const h = harness(), read = h.scan(new AbortController().signal);
    const rejected = assert.rejects(read, { message: off ? 'タッチして開く設定を、確かめてね。' : 'REMORIの底にタッチしてね。' });
    await h.ready;
    if (off) h.emit('state', { state: 'off' }); else h.tag('example.com/p/not-remori');
    await rejected; h.clean();
  }
});

test('ログイン用の案内を渡した場合は、無効なタグでも本のページへ誘導しない', { timeout: 1000 }, async () => {
  const h = harness(), message = 'スマホを、自分のREMORIの底にかざしてね。';
  const read = h.scan(new AbortController().signal, message);
  const rejected = assert.rejects(read, { message });
  await h.ready; h.tag('example.com/unknown');
  await rejected; h.clean();
});
