import { useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { StartupContext } from '../lib/startup';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { theme as t } from '../theme';
import { LoadingBook } from './loading';

const LOGO_ONLY_MS = 300;
const REVEAL_MS = 260;

export function StartupBoundary({ ready, children, onFirstFrame }: PropsWithChildren<{ ready: boolean; onFirstFrame?: () => void }>) {
  const reduced = useReducedMotion();
  const [active, setActive] = useState(true), [expanded, setExpanded] = useState(false), [leaving, setLeaving] = useState(false);
  const [laidOut, setLaidOut] = useState(false), [painted, setPainted] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const blockers = useRef(new Set<symbol>());
  const paintedAt = useRef<number | null>(null);
  const pending = useCallback((id: symbol, waiting: boolean) => {
    if (waiting) blockers.current.add(id); else blockers.current.delete(id);
    setPendingCount(blockers.current.size);
  }, []);
  const context = useMemo(() => ({ active, pending }), [active, pending]);
  const firstFrame = useCallback(() => { paintedAt.current ??= Date.now(); setPainted(true); }, []);
  useEffect(() => { if (painted) onFirstFrame?.(); }, [onFirstFrame, painted]);
  useEffect(() => {
    // ネイティブのロゴから引き継いでから数える。高速起動には最低待ち時間を置かない。
    if (!painted || !active || (ready && laidOut && !pendingCount)) return;
    const elapsed = Date.now() - (paintedAt.current ?? Date.now());
    const timer = setTimeout(() => setExpanded(true), Math.max(0, LOGO_ONLY_MS + 1 - elapsed));
    return () => clearTimeout(timer);
  }, [active, laidOut, painted, pendingCount, ready]);
  useEffect(() => {
    if (!active || !painted || !ready || !laidOut || pendingCount) return;
    let secondFrame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // 認証→ホーム・ページ→会話など、入れ子の読み込みの登録が済むまで待つ。
    const first = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        if (blockers.current.size) return;
        if (!expanded || reduced) { setActive(false); return; }
        setLeaving(true);
        timer = setTimeout(() => setActive(false), REVEAL_MS);
      });
    });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(secondFrame); clearTimeout(timer); };
  }, [active, expanded, laidOut, painted, pendingCount, ready, reduced]);
  return <StartupContext.Provider value={context}><View style={s.root}>
    <View style={s.root} onLayout={() => setLaidOut(true)} pointerEvents={active ? 'none' : 'auto'}
      accessibilityElementsHidden={active} importantForAccessibility={active ? 'no-hide-descendants' : 'auto'} aria-hidden={active}>
      {children}
    </View>
    {active && <StartupScene expanded={expanded} leaving={leaving && ready && pendingCount === 0} onFirstFrame={firstFrame} />}
  </View></StartupContext.Provider>;
}

// 開発用のコマ送りも本番と同じ待ち姿を描く。
export function StartupScene({ expanded, leaving = false, onFirstFrame, frameMs, revealFrame }: {
  expanded: boolean; leaving?: boolean; onFirstFrame?: () => void; frameMs?: number; revealFrame?: number;
}) {
  const reduced = useReducedMotion();
  const arrival = useSharedValue(0);
  useEffect(() => { arrival.set(revealFrame ?? withTiming(leaving ? 1 : 0, { duration: reduced ? 0 : REVEAL_MS })); return () => cancelAnimation(arrival); }, [arrival, leaving, reduced, revealFrame]);
  const fade = useAnimatedStyle(() => ({ opacity: 1 - arrival.value }));
  return <Animated.View testID="startup-screen" accessibilityViewIsModal accessibilityLabel="REMORI" accessibilityState={{ busy: true }} style={[StyleSheet.absoluteFill, { backgroundColor: t.color.background, alignItems: 'center', justifyContent: 'center', gap: 24 }, fade]}>

    <View testID="startup-logo" style={{ width: 230, flexShrink: 0 }}>
      <Text style={{ textAlign: 'center', color: t.color.muted, fontFamily: t.font.ja, fontSize: 13, lineHeight: 22 }}>埋もれる思い出の お守り</Text>
      <Image source={require('../../assets/splash.png')} contentFit="contain" transition={0} style={{ width: 230, height: 105 }} onDisplay={onFirstFrame} onError={onFirstFrame} />
    </View>
    {expanded && <LoadingBook frameMs={frameMs} />}
  </Animated.View>;
}
const s = StyleSheet.create({ root: { flex: 1, backgroundColor: t.color.background } });
