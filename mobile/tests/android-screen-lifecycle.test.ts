import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { AndroidNavigationGuard } from '../src/lib/android-navigation';

function load(file: string, mocks: Record<string, unknown>) {
  const exports: Record<string, (...args: never[]) => unknown> = {};
  const code = ts.transpileModule(readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code, { exports, __DEV__: false, require: (name: string) => {
    assert.ok(name in mocks, name); return mocks[name];
  } });
  return exports;
}

test('端末の戻るは画面と同じ処理を呼び、送信中は閉じず、フォーカス解除時に登録を外す', () => {
  let handle = () => false, cleanup = () => {}, back = 0, removed = 0;
  const exports = load('lib/use-screen-back.ts', {
    react: { useCallback: (fn: unknown) => fn },
    'react-native': { Platform: { OS: 'android' }, BackHandler: { addEventListener: (_: string, fn: () => boolean) => { handle = fn; return { remove: () => { removed++; } }; } } },
    'expo-router': { useFocusEffect: (fn: () => () => void) => { cleanup = fn(); }, useNavigation: () => ({ setOptions: () => assert.fail('Androidのスワイプ設定は変えない') }) },
    './use-android-link-guard': { useAndroidLinkGuard: () => {} },
  });
  const useBack = exports.useScreenBack as (back?: () => void, blocked?: boolean) => void;
  useBack(() => { back++; }); assert.equal(handle(), true); assert.equal(back, 1); cleanup();
  useBack(() => { back++; }, true); assert.equal(handle(), true); assert.equal(back, 1); cleanup();
  useBack(); assert.equal(handle(), false); cleanup();
  assert.equal(removed, 3);
});

test('iPhoneのスワイプ戻りは入力中に止め、解除・離脱で戻す', () => {
  const options: boolean[] = [], cleanups: (() => void)[] = [];
  const exports = load('lib/use-screen-back.ts', {
    react: { useCallback: (fn: unknown) => fn },
    'react-native': { Platform: { OS: 'ios' }, BackHandler: { addEventListener: () => ({ remove: () => {} }) } },
    'expo-router': {
      useNavigation: () => ({ setOptions: ({ gestureEnabled }: { gestureEnabled: boolean }) => { options.push(gestureEnabled); } }),
      useFocusEffect: (fn: () => (() => void) | undefined) => { const cleanup = fn(); if (cleanup) cleanups.push(cleanup); },
    },
    './use-android-link-guard': { useAndroidLinkGuard: () => {} },
  });
  const useBack = exports.useScreenBack as (back?: () => void, blocked?: boolean) => void;
  useBack(() => {}, true); assert.deepEqual(options, [false]);
  cleanups.splice(0).forEach(cleanup => cleanup()); assert.deepEqual(options, [false, true]);
  useBack(() => {}, false); assert.equal(options.at(-1), true);
  cleanups.forEach(cleanup => cleanup());
});

test('外部タッチの保護はAndroidのフォーカス中だけ有効で、iPhoneには登録しない', () => {
  for (const platform of ['android', 'ios']) {
    const navigation = new AndroidNavigationGuard();
    let cleanup: (() => void) | undefined;
    const exports = load('lib/use-android-link-guard.ts', {
      react: { useCallback: (fn: unknown) => fn },
      'react-native': { Platform: { OS: platform } },
      'expo-router': { useFocusEffect: (fn: () => (() => void) | undefined) => { cleanup = fn(); } },
      './android-navigation': { androidNavigation: navigation },
    });
    const target = { kind: 'page' as const, id: 'book' };
    (exports.useAndroidLinkGuard as (value: typeof target) => void)(target);
    assert.equal(navigation.ignores(target), platform === 'android');
    cleanup?.();
    assert.equal(navigation.ignores(target), false);
  }
});

test('本を閉じる背景移動は維持し、Androidの認証画面からの復帰だけを除く', () => {
  for (const platform of ['android', 'ios']) {
    const navigation = new AndroidNavigationGuard();
    let appState: ((state: string) => void) | undefined, cleanup = () => {}, closed = 0, replaced = 0;
    const finish = navigation.beginAuth();
    const exports = load('features/scanned-page.tsx', {
      react: { useEffect: (fn: () => () => void) => { cleanup = fn(); } },
      'react-native': { Platform: { OS: platform }, AppState: { currentState: 'background', addEventListener: (_: string, fn: (state: string) => void) => { appState = fn; return { remove: () => {} }; } } },
      'expo-router': { router: { replace: () => { replaced++; } }, useNavigation: () => ({ addListener: () => () => {} }) },
      '../lib/android-navigation': { androidNavigation: navigation },
    });
    (exports.ScannedPage as (props: { close: () => void; children: null }) => unknown)({ close: () => { closed++; }, children: null });
    assert.equal(closed, platform === 'android' ? 0 : 1);
    finish(); appState?.('active'); appState?.('background');
    assert.equal(closed, platform === 'android' ? 1 : 2);
    assert.equal(replaced, closed);
    cleanup();
  }
});
