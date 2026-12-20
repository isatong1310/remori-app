import { useRef, useState } from 'react';
export function usePageAction() {
  const [failure, setFailure] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const acting = useRef(false);
  async function run(action: () => Promise<unknown>) {
    if (acting.current) return;
    acting.current = true; setBusy(true); setError(null); setFailure(null);
    try { await action(); } catch (e) { setFailure(e); setError(e instanceof Error ? e.message : 'うまくいかなかったみたい。もう一度、試してみよう。'); }
    finally { acting.current = false; setBusy(false); }
  }
  return { busy, error, failure, run };
}
