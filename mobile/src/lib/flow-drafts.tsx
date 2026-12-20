import { createContext, useContext, useMemo, useState, type Dispatch, type SetStateAction } from 'react';

// タッチし直す間だけ、本人の書きかけをメモリに保つ。画面を離れると破棄し、端末には保存しない。
export const FlowDrafts = createContext<Map<string, unknown> | null>(null);

export function useFlowDraft<T>(key: string, create: () => T): T {
  const drafts = useContext(FlowDrafts);
  return useMemo(() => {
    if (!drafts) return create();
    if (!drafts.has(key)) drafts.set(key, create());
    return drafts.get(key) as T;
  }, [drafts, key]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function useDraftState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const draft = useFlowDraft(key, () => {
    let value = initial;
    return { read: () => value, write: (next: SetStateAction<T>) => {
      value = typeof next === 'function' ? (next as (previous: T) => T)(value) : next;
      return value;
    } };
  });
  const [value, update] = useState(draft.read);
  const setValue: Dispatch<SetStateAction<T>> = next => {
    // effectを待たずに保つので、同じ描画で期限を迎えても最後の入力を失わない。
    update(draft.write(next));
  };
  return [value, setValue];
}
