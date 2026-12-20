import { createContext, useContext, useLayoutEffect, useState } from 'react';

export type StartupContextValue = {
  active: boolean;
  pending: (id: symbol, waiting: boolean) => void;
};
export const StartupContext = createContext<StartupContextValue | null>(null);

// 起動中だけ、入れ子の読み込みも含めて最初の画面の準備を待つ。
// 起動が終わった後のページ読み込み・会話待ちは従来の表示に戻す。
export function useStartupLoading(loading: boolean) {
  const startup = useContext(StartupContext);
  const [id] = useState(() => Symbol('startup-loading'));
  const active = startup?.active ?? false;
  const pending = startup?.pending;
  useLayoutEffect(() => {
    if (!active || !pending) return;
    pending(id, loading);
    return () => pending(id, false);
  }, [active, id, loading, pending]);
  return active;
}
