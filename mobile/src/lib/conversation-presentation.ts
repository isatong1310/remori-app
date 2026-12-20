// 入力欄以外は「空かどうか」だけを見る。同じ入力状態なら画面のsnapshotを再利用する。
// 本文・通信・エラーの更新は取りこぼさず、入力そのものは元のsessionに即時反映する。
export function presentationReader<T extends { input: string }>(read: () => T) {
  let previous: T | undefined;
  let result: (Omit<T, 'input'> & { hasInput: boolean }) | undefined;
  return () => {
    const state = read(), hasInput = !!state.input.trim();
    if (previous && result && hasInput === result.hasInput &&
      (Object.keys(state) as (keyof T)[]).every(key => key === 'input' || state[key] === previous![key])) return result;
    previous = state;
    const { input: _input, ...rest } = state;
    result = { ...rest, hasInput };
    return result;
  };
}
