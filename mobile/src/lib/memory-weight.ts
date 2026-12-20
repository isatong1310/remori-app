export const WEIGHT_SAMPLE_MS = 240;
type Item = { kind: string; text?: string };
export type WeightSource = {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => { input: string; items: readonly Item[] };
};
type Timer = ReturnType<typeof setTimeout>;
type Clock = { set: (callback: () => void, ms: number) => Timer; clear: (timer: Timer) => void };

// 回数や終わりは表さない。文字量をゆるく飽和させた、画面内だけの見た目の重み。
export function memoryWeight(length: number) { return 1 - Math.exp(-Math.max(0, length) / 420); }

export function observeMemoryWeight(source: WeightSource, update: (weight: number) => void,
  clock: Clock = { set: (callback, ms) => setTimeout(callback, ms), clear: clearTimeout }) {
  let timer: Timer | undefined, disposed = false, previousItems: readonly Item[] | undefined;
  let spokenLength = 0, lastWeight = -1;
  const sample = () => {
    timer = undefined;
    if (disposed) return;
    const { input, items } = source.getSnapshot();
    // 会話履歴の走査や文字の整形も、キー入力中ではなく間引いた処理内で行う。
    if (items !== previousItems) {
      previousItems = items;
      spokenLength = items.reduce((length, item) => length + (item.kind === 'me' ? (item.text ?? '').replace(/\[\[[^\]]*\]\]/g, '').trim().length : 0), 0);
    }
    const weight = memoryWeight(spokenLength + input.trim().length);
    if (Math.abs(weight - lastWeight) >= .005 || weight === 0 && lastWeight !== 0) { lastWeight = weight; update(weight); }
  };
  const unsubscribe = source.subscribe(() => {
    // 連続入力でも延期し続けず、最大240msごとに最新の文字列を読む。
    if (timer === undefined && !disposed) timer = clock.set(sample, WEIGHT_SAMPLE_MS);
  });
  sample();
  return () => { disposed = true; unsubscribe(); if (timer !== undefined) clock.clear(timer); };
}
