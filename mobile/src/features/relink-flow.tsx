import { Entrance } from '../components/motion';
import { feedback } from '../lib/feedback';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler } from 'react-native';
import { RelinkConfirm, RelinkDone, RelinkIntro, RelinkList, RelinkScan } from './relink-views';
import type { CallApi } from '../lib/api';
import { scanTag } from '../lib/nfc';
import { markRelinked, newPageId, relinkFailure, RelinkSubmission, type RelinkResult, type RelinkTrip } from '../lib/relink';

type Stage = 'intro' | 'list' | 'scan' | 'confirm' | 'done';
type Initial = { stage: Stage; trip?: RelinkTrip; toPageId?: string; position?: number | null; completed?: string[]; result?: RelinkResult };
export function RelinkFlow({ trips, api, readProof, home, blocked, scan = scanTag, positions = {}, initial }: { trips: RelinkTrip[]; api: CallApi; readProof: () => string | null; home: () => void; blocked: (message: string) => void; scan?: typeof scanTag; positions?: Record<string, number>; initial?: Initial }) {
  const [stage, setStage] = useState<Stage>(initial?.stage ?? 'intro');
  const [trip, setTrip] = useState<RelinkTrip | null>(initial?.trip ?? null);
  const [target, setTarget] = useState<string | null>(initial?.toPageId ?? null);
  const [completed, setCompleted] = useState<ReadonlySet<string>>(new Set(initial?.completed));
  const [result, setResult] = useState<RelinkResult | null>(initial?.result ?? null);
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState<unknown>(null);
  const [scanning, setScanning] = useState(false);
  const action = useRef<AbortController | null>(null);
  const submission = useMemo(() => new RelinkSubmission(api, readProof), [api, readProof]);
  useEffect(() => () => { action.current?.abort(); }, []);
  function list() {
    if (busy) return;
    action.current?.abort(); action.current = null;
    setTarget(null); setFailure(null); setTrip(null); setStage('list'); setScanning(false);
  }
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy) return true;
      if (stage === 'scan' || stage === 'confirm' || stage === 'done') { list(); return true; }
      if (stage === 'list') { setStage('intro'); return true; }
      return false;
    });
    return () => handler.remove();
  });
  async function startScan(selected: RelinkTrip) {
    if (action.current || completed.has(selected.id)) return;
    const controller = new AbortController(); action.current = controller;
    setTrip(selected); setTarget(null); setFailure(null); setStage('scan'); setScanning(true);
    try {
      const scanned = await scan(controller.signal, '新しいページに、スマホをタッチしてね。');
      if (controller.signal.aborted) return;
      if (!scanned) { list(); return; }
      feedback('scan');
      setTarget(newPageId(scanned, selected.id)); setStage('confirm');
    } catch (error) { if (!controller.signal.aborted) setFailure(error); }
    finally { if (action.current === controller) { action.current = null; setScanning(false); } }
  }
  async function confirm() {
    if (action.current || !trip || !target || completed.has(trip.id)) return;
    const controller = new AbortController(); action.current = controller;
    setBusy(true); setFailure(null);
    try {
      const value = await submission.submit(trip.id, target, controller.signal);
      if (!value || controller.signal.aborted) return;
      setCompleted(ids => markRelinked(ids, trip.id)); setResult(value); setStage('done');
    } catch (error) {
      if (controller.signal.aborted) return;
      const problem = relinkFailure(error);
      if (problem.action === 'home' || problem.action === 'login') blocked(problem.message);
      else setFailure(error);
    } finally { if (action.current === controller) { action.current = null; setBusy(false); } }
  }
  const problem = failure ? relinkFailure(failure) : null;
  function content() {
  if (stage === 'intro') return <RelinkIntro next={() => setStage('list')} back={home} />;
  if (stage === 'scan' && trip) return <RelinkScan cancel={list} error={problem?.message} retry={!scanning ? () => void startScan(trip) : undefined} />;
  if (stage === 'confirm' && trip && target) return <RelinkConfirm trip={trip} position={positions[target] ?? initial?.position ?? null} confirm={() => void confirm()} cancel={list} busy={busy} error={problem?.message} rescan={problem?.action === 'scan' ? () => void startScan(trip) : undefined} />;
  if (stage === 'done' && result) return <RelinkDone result={result} next={list} home={home} />;
  return <RelinkList trips={trips} completed={completed} choose={selected => void startScan(selected)} back={() => setStage('intro')} />;
  }
  return <Entrance key={stage} style={{flex:1}}>{content()}</Entrance>;
}
