import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useIsFocused } from 'expo-router';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { theme } from '../theme';
import { talkColor } from '../lib/talk-colors';

// 墨を深くした会話だけの色。アプリ全体のテーマは変えない。
export { talkColor } from '../lib/talk-colors';
type Night = { trip: boolean; leaving: boolean; leave: (next: () => void | Promise<void>) => Promise<void> };
const Context = createContext<Night | null>(null);
export const useTalkNight = () => useContext(Context);

export function TalkNight({ children, trip = false }: PropsWithChildren<{ trip?: boolean }>) {
  const reduced = useReducedMotion();
  const focused = useIsFocused();
  const [white] = useState(() => new Animated.Value(1));
  const alive = useRef(true), exiting = useRef(false);
  const [ready, setReady] = useState(false), [leaving, setLeaving] = useState(false), [lightStatus, setLightStatus] = useState(false);
  const duration = useRef(180);
  useEffect(() => { duration.current = reduced ? 180 : 1000; }, [reduced]);
  useEffect(() => {
    const listener = white.addListener(({ value }) => setLightStatus(value < .5));
    return () => white.removeListener(listener);
  }, [white]);
  useEffect(() => {
    alive.current = true;
    // OSの初回の返答を待ち、通常設定を短い切りかえで始めてしまわない。
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => true).then(() => { if (alive.current) setReady(true); });
    return () => { alive.current = false; white.stopAnimation(); };
  }, [white]);
  useEffect(() => {
    if (!ready || exiting.current) return;
    const animation = Animated.timing(white, { toValue: 0, duration: reduced ? 180 : 1000, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [ready, reduced, white]);
  const leave = useCallback(async (next: () => void | Promise<void>) => {
    if (exiting.current || !alive.current) return;
    exiting.current = true; setLeaving(true);
    const completed = await new Promise<boolean>(resolve => Animated.timing(white, {
      toValue: 1, duration: duration.current, easing: Easing.inOut(Easing.quad), useNativeDriver: true,
    }).start(({ finished }) => resolve(finished)));
    if (!completed || !alive.current) return;
    try { await next(); }
    finally {
      // 更新に失敗して会話が残った場合も、エラーと再試行を見える状態へ戻す。
      if (alive.current) {
        exiting.current = false; setLeaving(false);
        Animated.timing(white, { toValue: 0, duration: duration.current, useNativeDriver: true }).start();
      }
    }
  }, [white]);
  const value = useMemo(() => ({ trip, leaving, leave }), [trip, leaving, leave]);
  return <Context.Provider value={value}><View testID="talk-night" style={s.root}>
    {focused && <StatusBar style={lightStatus ? 'light' : 'dark'} animated />}
    <View style={s.root} pointerEvents={leaving ? 'none' : 'auto'} accessibilityElementsHidden={leaving} importantForAccessibility={leaving ? 'no-hide-descendants' : 'auto'}>{children}</View>
    <Animated.View testID="talk-night-dissolve" pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.color.background, opacity: white }]} />
  </View></Context.Provider>;
}
const s = StyleSheet.create({ root: { flex: 1, backgroundColor: talkColor.background } });
