import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import { FeedbackEngine, soundDurations, type SoundName } from '../src/lib/feedback-engine';
import { FeedbackSettings } from '../src/lib/feedback-settings';

// 実際のOS接続部を読み、expo-audio/Hapticsだけ差し替えて呼出順を確かめる。
async function harness(platform = 'ios') {
  const modes: Record<string, unknown>[] = [], effects: string[] = [], played: string[] = [];
  const hooks: (() => (() => void))[] = [], pending: (() => void)[] = [], seeks: (() => void)[] = [];
  const unloaded = new Set<string>(), failed = new Set<string>();
  let hold = false, holdSeek = false, now = 1000;
  const events = new Map<string, (value: unknown) => void>();
  const subscription = (name: string, fn: (value: unknown) => void) => { events.set(name, fn); return { remove() { events.delete(name); } }; };
  const module = { exports: {} as typeof import('../src/lib/feedback') };
  const code = ts.transpileModule(readFileSync(new URL('../src/lib/feedback.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, { exports: module.exports, require(name: string) {
    if (name.endsWith('.wav')) return name;
    if (name === 'react') return { useEffect: (fn: () => (() => void)) => hooks.push(fn) };
    if (name === 'react-native') return { Platform: { OS: platform }, AppState: { currentState: 'active', addEventListener: subscription }, AccessibilityInfo: { addEventListener: subscription, isScreenReaderEnabled: async () => false, isReduceMotionEnabled: async () => false } };
    if (name === './feedback-engine') return { FeedbackEngine: class extends FeedbackEngine {
      constructor(...args: ConstructorParameters<typeof FeedbackEngine>) { super(args[0], args[1], () => now); }
    } };
    if (name === './feedback-settings') return { FeedbackSettings };
    if (name === './feedback-storage') return { feedbackStorage: { get: async () => null, set: async () => {} } };
    if (name === 'expo-audio') return {
      preload: async () => {},
      setAudioModeAsync: async (mode: Record<string, unknown>) => { modes.push(mode); if (hold) await new Promise<void>(resolve => pending.push(resolve)); },
      createAudioPlayer: (source: string) => {
        const file = source.split('/').at(-1)!;
        return {
          get isLoaded() { return !unloaded.has(file); }, pause() {}, remove() {},
          seekTo: async () => { if (holdSeek) await new Promise<void>(resolve => seeks.push(resolve)); },
          play: () => { if (failed.has(file)) throw Error('再生できない'); played.push(file); },
        };
      },
    };
    if (name === 'expo-haptics') return {
      AndroidHaptics: { Virtual_Key: 'key', Segment_Tick: 'tick', Segment_Frequent_Tick: 'small-tick', Confirm: 'confirm', Reject: 'reject' },
      ImpactFeedbackStyle: { Soft: 'soft', Light: 'light' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
      performAndroidHapticsAsync: async (kind: string) => { effects.push(`android:${kind}`); },
      notificationAsync: async (kind: string) => { effects.push(`notification:${kind}`); },
      impactAsync: async (kind: string) => { effects.push(`impact:${kind}`); },
      selectionAsync: async () => { effects.push('selection'); },
    };
    throw Error(`想定外の依存: ${name}`);
  } });
  const api = module.exports; api.useFeedbackLifecycle(); const cleanup = hooks[0](); await api.initializeFeedback();
  const flush = async () => { await new Promise(resolve => setImmediate(resolve)); };
  await flush();
  return { api, cleanup, modes, effects, played, flush, unloaded, failed, tick: (ms = 1000) => { now += ms; },
    holdSeek: () => { holdSeek = true; }, releaseSeek: () => { holdSeek = false; seeks.splice(0).forEach(fn => fn()); },
    emit: (name: string, value: unknown) => events.get(name)?.(value), hold: () => { hold = true; }, release: () => { hold = false; pending.splice(0).forEach(fn => fn()); } };
}

test('iOSは消音を尊重し、軽い／柔らかい／選択／成功／注意を使い分ける', async () => {
  for (const [name, effect] of [['tap','impact:light'],['touch','impact:soft'],['select','selection'],['bind','notification:success'],['error','notification:warning']] as const) {
    const h = await harness(); h.api.feedback(name); await h.flush();
    assert.deepEqual(h.effects, [effect]); assert(h.modes.every(mode => mode.playsInSilentMode === false && mode.shouldPlayInBackground === false)); h.cleanup();
  }
});
test('Androidは端末の専用触覚を使う', async () => {
  for (const [name, effect] of [['tap','key'],['touch','tick'],['select','small-tick'],['scan','confirm'],['error','reject']] as const) {
    const h = await harness('android'); h.api.feedback(name); await h.flush(); assert.deepEqual(h.effects, [`android:${effect}`]); h.cleanup();
  }
});
test('媒体がすべて終わった後に消音モードを復元し、その完了までは鳴らさない', async () => {
  const h = await harness(); const mic = h.api.suspendFeedback(), video = h.api.suspendFeedback(); const before = h.modes.length;
  mic(); await h.flush(); assert.equal(h.modes.length, before);
  h.hold(); video(); await h.flush(); assert.equal(h.modes.length, before + 1);
  h.api.feedback('touch'); await h.flush(); assert.deepEqual(h.played, []);
  let ready = false; const barrier = h.api.settleFeedbackAudio().then(() => { ready = true; }); await h.flush(); assert.equal(ready, false);
  h.release(); await barrier; await h.flush(); h.api.feedback('scan'); await h.flush();
  assert.deepEqual(h.played, ['scan.wav']); assert(h.modes.every(mode => mode.playsInSilentMode === false)); h.cleanup();
});
test('媒体中の背景復帰でも音声セッションを上書きしない', async () => {
  const h = await harness(); const release = h.api.suspendFeedback(); const before = h.modes.length;
  h.emit('change', 'background'); h.emit('change', 'active'); await h.flush(); assert.equal(h.modes.length, before);
  h.api.feedback('bind'); await h.flush(); assert.deepEqual(h.played, []); release(); await h.flush(); h.cleanup();
});

test('全12操作音は別テイクを交互に使い、同じ音源を続けない', async () => {
  const h = await harness();
  for (const name of Object.keys(soundDurations) as SoundName[]) {
    const before = h.played.length;
    for (let index = 0; index < 3; index++) { h.tick(2000); h.api.feedback(name); await h.flush(); }
    assert.deepEqual(h.played.slice(before), [`${name}.wav`, `${name}-alt.wav`, `${name}.wav`]);
  }
  h.cleanup();
});

test('読込待ちや再生失敗では同じ音に戻さず、次のテイクを待つ', async () => {
  for (const unavailable of ['unloaded', 'failed'] as const) {
    const h = await harness(); h.api.feedback('select'); await h.flush();
    h[unavailable].add('select-alt.wav'); h.tick(); h.api.feedback('select'); await h.flush();
    assert.deepEqual(h.played, ['select.wav'], unavailable);
    h[unavailable].delete('select-alt.wav'); h.tick(); h.api.feedback('select'); await h.flush();
    assert.deepEqual(h.played, ['select.wav', 'select-alt.wav'], unavailable); h.cleanup();
  }
});

test('音声入力で取り消された再生は、交互に鳴らす順番を消費しない', async () => {
  const h = await harness(); h.api.feedback('page'); await h.flush();
  h.tick(); h.holdSeek(); h.api.feedback('page'); await h.flush();
  const resume = h.api.suspendFeedback(); h.releaseSeek(); await h.flush();
  assert.deepEqual(h.played, ['page.wav']);
  resume(); await h.flush(); h.tick(); h.api.feedback('page'); await h.flush();
  assert.deepEqual(h.played, ['page.wav', 'page-alt.wav']); h.cleanup();
});

// 試聴の実コンポーネントを通し、OSとの接続と音源の読込だけを差し替える。
function musicPreview(holdMode = false) {
  type Element = { type: (props: Record<string, unknown>) => Element; props: Record<string, unknown> };
  const effects: (() => void | (() => void))[] = [], focus: (() => (() => void))[] = [], events: string[] = [];
  const status = { isLoaded: true, playing: false, didJustFinish: false, error: null };
  let appState = (_state: string) => {}, finishMode = () => {};
  const exports: { MusicPreview?: (props: Record<string, unknown>) => Element } = {};
  const code = ts.transpileModule(readFileSync(new URL('../src/components/music-preview.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, { exports, require(name: string) {
    if (name.endsWith('.wav')) return name;
    if (name === 'react/jsx-runtime') return jsx;
    if (name === 'react') return { useCallback: (fn: unknown) => fn, useRef: (value: unknown) => ({ current: value }), useState: (value: unknown) => [value, () => {}], useEffect: (fn: () => void | (() => void)) => effects.push(fn) };
    if (name === 'react-native') return { View: 'View', AppState: { addEventListener: (_: string, fn: typeof appState) => { appState = fn; return { remove() {} }; } } };
    if (name === 'expo-router') return { useFocusEffect: (fn: () => () => void) => focus.push(fn) };
    if (name === 'expo-audio') return {
      useAudioPlayer: () => ({ pause: () => { events.push('pause'); status.playing = false; }, seekTo: async (at: number) => events.push(`seek:${at}`), play: () => { events.push('play'); status.playing = true; } }),
      useAudioPlayerStatus: () => status,
      setAudioModeAsync: async (mode: Record<string, unknown>) => { assert.equal(mode.allowsRecording, false); assert.equal(mode.shouldPlayInBackground, false); events.push('mode'); if (holdMode) await new Promise<void>(resolve => { finishMode = resolve; }); },
    };
    if (name === '../lib/feedback') return { settleFeedbackAudio: async () => {}, suspendFeedback: () => { events.push('suspend'); return () => events.push('resume'); } };
    if (name === './feedback-pressable') return { Pressable: 'Pressable' };
    if (name === './journey-ui') return { ErrorLine: 'ErrorLine', Text: 'Text' };
    if (name === '../theme') return { theme: { color: {} } };
    throw Error(`想定外の依存: ${name}`);
  } });
  const sample = exports.MusicPreview!({ music: 'warm', label: 'あたたかい', disabled: false });
  const tree = sample.type(sample.props), button = (tree.props.children as Element[])[0];
  const cleanups = [...focus.map(fn => fn()), ...effects.map(fn => fn()).filter((fn): fn is () => void => typeof fn === 'function')];
  return { events, press: button.props.onPress as () => void, background: () => appState('background'), releaseMode: () => finishMode(), cleanup: () => cleanups.forEach(fn => fn()), flush: () => new Promise(resolve => setImmediate(resolve)) };
}

test('音楽は試聴を押したときだけ鳴り、背景移動・画面離脱で止まり操作音も戻る', async () => {
  const h = musicPreview();
  assert.deepEqual(h.events, []);
  h.press(); await h.flush();
  assert.deepEqual(h.events, ['suspend', 'mode', 'seek:0', 'play']);
  h.background(); assert.equal(h.events.at(-2), 'pause'); assert.equal(h.events.at(-1), 'resume');
  h.cleanup(); assert.equal(h.events.filter(event => event === 'resume').length, 1);
});

test('音楽の準備中に離れたら、遅れた音声セッションの返事から鳴り始めない', async () => {
  const h = musicPreview(true);
  h.press(); await h.flush();
  assert.equal(h.events.at(-1), 'mode');
  h.background(); h.releaseMode(); await h.flush();
  assert.equal(h.events.filter(event => event === 'play').length, 0);
  assert.equal(h.events.filter(event => event === 'resume').length, 1);
  h.cleanup();
});
