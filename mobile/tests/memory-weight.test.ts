import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryWeight, observeMemoryWeight, WEIGHT_SAMPLE_MS, type WeightSource } from '../src/lib/memory-weight';
import { presentationReader } from '../src/lib/conversation-presentation';

function fixture() {
  let state: ReturnType<WeightSource['getSnapshot']> = { input: '', items: [] };
  const listeners = new Set<() => void>(), timers = new Map<number, () => void>();
  const values: number[] = []; let id = 0;
  const source: WeightSource = { getSnapshot: () => state, subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; } };
  const stop = observeMemoryWeight(source, value => values.push(value), {
    set: (callback, ms) => { assert.equal(ms, WEIGHT_SAMPLE_MS); timers.set(++id, callback); return id as unknown as ReturnType<typeof setTimeout>; },
    clear: timer => { timers.delete(timer as unknown as number); },
  });
  return { values, stop, timers, patch: (next: Partial<typeof state>) => { state = { ...state, ...next }; listeners.forEach(listener => listener()); }, tick: () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(callback => callback()); } };
}

test('短い言葉からゆっくり重くなり、上限を越えず回数には依存しない', () => {
  assert.equal(memoryWeight(-10), 0);
  assert.ok(memoryWeight(20) > 0 && memoryWeight(20) < memoryWeight(200));
  assert.ok(memoryWeight(200) < memoryWeight(1000));
  assert.ok(memoryWeight(100000) <= 1);
});
test('100回の連続入力を1回にまとめ、最後の入力を読む', () => {
  const f = fixture();
  for (let i = 1; i <= 100; i++) f.patch({ input: 'あ'.repeat(i) });
  assert.deepEqual(f.values, [0]);
  assert.equal(f.timers.size, 1);
  f.tick();
  assert.deepEqual(f.values, [0, memoryWeight(100)]);
  f.patch({ input: 'あ'.repeat(200) }); f.tick();
  assert.equal(f.values.at(-1), memoryWeight(200));
  f.stop();
});
test('送信で入力が会話に移っても二重に数えず、REMORIと写真記号は含めない', () => {
  const f = fixture();
  f.patch({ input: '海を見ていた。' }); f.tick();
  const written = f.values.at(-1);
  f.patch({ input: '', items: [{ kind: 'me', text: '[[photo:1]]海を見ていた。' }, { kind: 'remori', text: '返事'.repeat(1000) }, { kind: 'offer' }] }); f.tick();
  assert.equal(f.values.at(-1), written);
  assert.equal(f.values.length, 2);
  f.stop();
});
test('書き直し・取り消しも最新の文字に追いつく', () => {
  const f = fixture();
  f.patch({ input: 'あ'.repeat(800) }); f.tick();
  f.patch({ input: 'あ'.repeat(50) }); f.tick();
  assert.equal(f.values.at(-1), memoryWeight(50));
  f.patch({ input: ' \n ' }); f.tick();
  assert.equal(f.values.at(-1), 0);
  f.stop();
});
test('離脱や動きを減らす設定で、予約した処理と購読を片付ける', () => {
  const f = fixture(); f.patch({ input: 'まだ入力中' });
  const queued = [...f.timers.values()];
  f.stop(); assert.equal(f.timers.size, 0);
  queued.forEach(callback => callback());
  f.patch({ input: 'もう別の画面' }); f.tick();
  assert.deepEqual(f.values, [0]);
});
test('画面は空→入力ありの境目だけ再描画し、入力は即時に読める', () => {
  let state = { input: '', busy: false, items: [] as string[], error: null as string | null };
  const read = presentationReader(() => state), empty = read();
  assert.equal(read(), empty);
  state = { ...state, input: 'あ' }; const typing = read();
  assert.notEqual(typing, empty); assert.equal(typing.hasInput, true);
  for (let i = 0; i < 100; i++) { state = { ...state, input: `あ${i}` }; assert.equal(read(), typing); }
  assert.equal(state.input, 'あ99');
  state = { ...state, input: ' ' }; assert.equal(read().hasInput, false);
});
test('入力分離後も返事・送信・失敗・入力差し替えを取りこぼさない', () => {
  let state = { input: '海', busy: false, items: [] as string[], error: null as string | null, draft: '' };
  const read = presentationReader(() => state);
  for (const next of [{ busy: true }, { draft: '返事' }, { items: ['新しい話'] }, { error: '回線が切れた' }]) {
    const before = read(); state = { ...state, ...next }; assert.notEqual(read(), before);
  }
  state = { ...state, input: '' }; assert.equal(read().hasInput, false);
});
