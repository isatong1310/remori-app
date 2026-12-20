import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { HomeVisits, type HomeVisit } from './home-alive';
import type { HomeData } from './home';
import { sessionStorage } from './session-storage';

export const homeVisits = new HomeVisits(sessionStorage);
export function useHomeVisit(data: HomeData | null, userId?: string, visitKey?: number, visits = homeVisits) {
  const latest = useRef(data);
  useEffect(() => { latest.current = data; }, [data]);
  const [visit, setVisit] = useState<HomeVisit | null>(null);
  const ready = !!data;
  useEffect(() => {
    if (!ready || !userId) return;
    let controller: AbortController | undefined;
    const open = () => {
      controller?.abort(); controller = new AbortController();
      if (!latest.current) return;
      const signal = controller.signal;
      void visits.open(userId, latest.current, new Date(), signal).then(value => { if (value && !signal.aborted) setVisit(value); });
    };
    open();
    let background = false;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') { background = true; controller?.abort(); }
      if (state === 'active' && background) { background = false; open(); }
    });
    return () => { controller?.abort(); subscription.remove(); };
  }, [ready, userId, visitKey, visits]);
  return ready ? visit : null;
}
