import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

// 実際のフックを読み、Reactの状態保持と音声モジュールだけを差し替える。マイク・通信は使わない。
function harness() {
  let cursor = 0, text = '', mounted = false;
  const slots: unknown[] = [], cleanups: (() => void)[] = [];
  const events = new Map<string, (event?: unknown) => void>();
  let grant: (value: { granted: boolean }) => void = () => {};
  const calls = { permissions: 0, start: 0, stop: 0, abort: 0, suppressed: 0, resumed: 0 };
  const native = {
    isRecognitionAvailable: () => true,
    requestPermissionsAsync: () => { calls.permissions++; return new Promise<{ granted: boolean }>(resolve => { grant = resolve; }); },
    start: () => { calls.start++; }, stop: () => { calls.stop++; }, abort: () => { calls.abort++; },
  };
  const react = {
    useState(initial: unknown) {
      const at = cursor++;
      if (!mounted) slots[at] = initial;
      return [slots[at], (value: unknown) => { slots[at] = value; }];
    },
    useRef(initial: unknown) { const at = cursor++; if (!mounted) slots[at] = { current: initial }; return slots[at]; },
    useMemo(fn: () => unknown) { const at = cursor++; if (!mounted) slots[at] = fn(); return slots[at]; },
    useEffect(fn: () => (() => void) | void) { if (!mounted) { const cleanup = fn(); if (cleanup) cleanups.push(cleanup); } },
  };
  const module = { exports: {} as { useVoiceInput: typeof import('../src/lib/voice').useVoiceInput } };
  const source = readFileSync(new URL('../src/lib/voice.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, { exports: module.exports, require: (name: string) => {
    if (name === 'react') return react;
    if (name === './feedback') return { feedback: () => {}, settleFeedbackAudio: async () => {}, suspendFeedback: () => { calls.suppressed++; return () => { calls.resumed++; }; } };
    if (name === 'expo-speech-recognition') return { ExpoSpeechRecognitionModule: native, useSpeechRecognitionEvent: (key: string, fn: (event?: unknown) => void) => events.set(key, fn) };
    throw Error(`想定外の依存: ${name}`);
  } });
  const render = () => { cursor = 0; const value = module.exports.useVoiceInput(text, value => { text = value; }); mounted = true; return value; };
  return { render, calls, allow: (allowed = true) => grant({ granted: allowed }), text: () => text, setText: (value: string) => { text = value; },
    emit: (key: string, event?: unknown) => events.get(key)?.(event), unmount: () => cleanups.forEach(fn => fn()),
    result: (transcript: string, isFinal: boolean) => events.get('result')?.({ isFinal, results: [{ transcript }] }),
  };
}

test('音声の許可待ち・開始通知待ちの両方で二重開始しない', async () => {
  const h = harness();
  const first = h.render().start();
  await h.render().start();
  assert.equal(h.calls.permissions, 1);
  h.allow(); await first;
  const second = h.render().start();
  h.allow(); await second;
  assert.equal(h.calls.start, 1);
});

test('許可待ちを取り消したあとに許可されても、音声を開始しない', async () => {
  const h = harness(); const pending = h.render().start();
  h.render().stop(); h.allow(); await pending;
  assert.equal(h.calls.start, 0);
});

test('画面を閉じた後に許可されても、音声を開始しない', async () => {
  const h = harness(); const pending = h.render().start();
  h.unmount(); h.allow(); await pending;
  assert.equal(h.calls.start, 0);
});

test('複数の確定区間を残し、途中の言葉だけを置き換え、停止後の最終結果を受け取る', async () => {
  const h = harness(); h.setText('旅のこと');
  const pending = h.render().start(); h.allow(); await pending; h.emit('start');
  h.result('海を見た。', true); h.result('夕日が', false); h.result('夕日がきれい。', true);
  assert.equal(h.text(), '旅のこと 海を見た。夕日がきれい。');
  h.render().stop();
  await h.render().start(); assert.equal(h.calls.start, 1);
  h.result('また行きたい。', true); h.emit('end');
  assert.equal(h.text(), '旅のこと 海を見た。夕日がきれい。また行きたい。');
  assert.equal(h.render().listening, false);
});

test('終了・画面を閉じた後の遅い結果で、送信後の入力欄を上書きしない', async () => {
  for (const exit of ['end', 'unmount']) {
    const h = harness(); const pending = h.render().start(); h.allow(); await pending; h.emit('start');
    if (exit === 'end') h.emit('end'); else h.unmount();
    h.setText('次の入力'); h.result('前の音声', true);
    assert.equal(h.text(), '次の入力', exit);
  }
});

test('マイクを許可しなかったときは開始せず、文字を残す', async () => {
  const h = harness(); h.setText('残しておく');
  const pending = h.render().start(); h.allow(false); await pending;
  assert.equal(h.calls.start, 0); assert.equal(h.text(), '残しておく');
  assert.equal(h.render().error, 'マイクが使えないので、文字で書いてね。');
  assert.equal(h.calls.suppressed, 1); assert.equal(h.calls.resumed, 1);
});

test('録音の許可待ちからendまで抑制し、画面を閉じても解除する', async () => {
  for (const end of ['end', 'unmount']) {
    const h = harness(); const pending = h.render().start();
    assert.equal(h.calls.suppressed, 1); assert.equal(h.calls.resumed, 0);
    h.allow(); await pending; h.emit('start'); h.render().stop(); assert.equal(h.calls.resumed, 0);
    if (end === 'end') h.emit('end'); else h.unmount();
    assert.equal(h.calls.resumed, 1);
  }
});
