import test from 'node:test';
import assert from 'node:assert/strict';
import { FeedbackSettings, feedbackHaptic } from '../src/lib/feedback-settings';
import { FeedbackEngine, type SoundName } from '../src/lib/feedback-engine';

test('初期値はオン・保存されたオフを復元する', async () => {
  const settings = new FeedbackSettings({ get: async () => 'off', set: async () => {} }, () => {});
  assert.deepEqual(settings.getSnapshot(), { sound: true, haptics: true });
  assert.equal(settings.ready, false);
  await settings.load();
  assert.deepEqual(settings.getSnapshot(), { sound: false, haptics: false });
  assert.equal(settings.ready, true);
});
test('読込中の操作を古い保存値で戻さず、連続した保存は操作順に行う', async () => {
  let finish!: (value: string) => void, stopped = 0;
  const writes: string[] = [];
  const settings = new FeedbackSettings({ get: () => new Promise(resolve => { finish = resolve; }), set: async value => { writes.push(value); } }, () => { stopped++; });
  const loading = settings.load();
  void settings.set('sound', false); void settings.set('haptics', false); const saving = settings.set('sound', true);
  finish('on'); await loading; await saving;
  assert.deepEqual(settings.getSnapshot(), { sound: true, haptics: false });
  assert.deepEqual(writes.map(value => JSON.parse(value)), [{ sound: false, haptics: true }, { sound: false, haptics: false }, { sound: true, haptics: false }]);
  assert.equal(stopped, 2);
});
test('普通の操作・選択・やわらかい反応・成功・注意を分ける', () => {
  assert.equal(feedbackHaptic('select'), 'selection');
  assert.equal(feedbackHaptic('tap'), 'light');
  for (const name of ['scan', 'bind'] as const) assert.equal(feedbackHaptic(name), 'success');
  for (const name of ['page', 'touch', 'listen', 'insight'] as const) assert.equal(feedbackHaptic(name), 'soft');
  assert.equal(feedbackHaptic('error'), 'warning');
  assert.equal(feedbackHaptic('reply'), null);
});

async function setup() {
  let now = 1000, stops = 0;
  const sounds: SoundName[] = [], haptics: string[] = [], pending: (() => void)[] = [];
  const settings = new FeedbackSettings({ get: async () => null, set: async () => {} }, () => engine.stop());
  const engine = new FeedbackEngine(settings, {
    stop: () => { stops++; },
    play: (name, current) => new Promise(resolve => { pending.push(() => { if (current()) sounds.push(name); resolve(); }); }),
    haptic: async kind => { haptics.push(kind); },
  }, () => now);
  await settings.load(); engine.setActive(true); engine.setAccessibility(false, false);
  return { engine, settings, sounds, haptics, stops: () => stops, flush: () => { pending.splice(0).forEach(finish => finish()); }, tick: (ms = 1000) => { now += ms; } };
}

test('分けた設定を復元し、壊れた設定でも起動を止めない', async () => {
  for (const [raw, expected] of [['{"sound":false,"haptics":true}', { sound: false, haptics: true }], ['broken', { sound: true, haptics: true }]] as const) {
    const settings = new FeedbackSettings({ get: async () => raw, set: async () => {} }, () => {}); await settings.load();
    assert.deepEqual(settings.getSnapshot(), expected); assert.equal(settings.ready, true);
  }
});
test('音だけオフ・振動だけオフが独立して働く', async () => {
  const h = await setup(); await h.settings.set('sound', false); h.engine.emit('scan'); h.flush();
  assert.deepEqual(h.sounds, []); assert.deepEqual(h.haptics, ['success']);
  await h.settings.set('sound', true); await h.settings.set('haptics', false); h.tick(); h.engine.emit('scan'); h.flush();
  assert.deepEqual(h.sounds, ['scan']); assert.deepEqual(h.haptics, ['success']);
});
test('送る・選ぶ・返事に音を付け、通常のタップ・失敗・録音開始は鳴らさない', async () => {
  const h = await setup();
  for (const name of ['tap', 'select', 'send', 'reply', 'error', 'listen'] as const) { h.tick(); h.engine.emit(name); h.flush(); }
  assert.deepEqual(h.sounds, ['select', 'send', 'reply']); assert.deepEqual(h.haptics, ['light', 'selection', 'light', 'warning', 'soft']);
});
test('連打と異なる種類の音を重ねず、結ぶ音は他の音を止めて優先する', async () => {
  const h = await setup(); h.engine.emit('page'); h.engine.emit('touch'); h.engine.emit('page'); h.flush();
  assert.deepEqual(h.sounds, ['page']);
  h.tick(120); h.engine.emit('bind'); h.flush(); h.tick(120); h.engine.emit('scan'); h.flush();
  assert.deepEqual(h.sounds, ['page', 'bind']); assert(h.stops() >= 2);
});
test('録音と動画の抑制が重なっても、両方終わるまで再開しない', async () => {
  const h = await setup(); h.engine.emit('page');
  const mic = h.engine.suspend(), video = h.engine.suspend(); h.flush(); h.engine.emit('bind');
  mic(); mic(); h.tick(); h.engine.emit('scan'); h.flush();
  assert.deepEqual(h.sounds, []); assert.deepEqual(h.haptics, ['soft']);
  video(); h.tick(); h.engine.emit('scan'); h.flush(); assert.deepEqual(h.sounds, ['scan']);
});
test('待っていた再生をオフ・背景化・読み上げ変更・時間切れで破棄する', async () => {
  for (const reason of ['off', 'background', 'reader', 'slow'] as const) {
    const h = await setup(); h.engine.emit('scan');
    if (reason === 'off') { await h.settings.set('sound', false); await h.settings.set('sound', true); }
    if (reason === 'background') { h.engine.setActive(false); h.engine.setActive(true); }
    if (reason === 'reader') h.engine.setAccessibility(true, false);
    if (reason === 'slow') h.tick(181);
    h.flush(); assert.deepEqual(h.sounds, [], reason);
  }
});
test('読み上げ・動きを減らす設定では、音なし・短い触覚だけ', async () => {
  for (const [reader, motion] of [[true, false], [false, true]]) {
    const h = await setup(); h.engine.setAccessibility(reader, motion); h.engine.emit('bind'); h.flush();
    assert.deepEqual(h.sounds, []); assert.deepEqual(h.haptics, ['soft']);
  }
});
