import { useEffect, useState, type PropsWithChildren } from 'react';
import { Platform, StyleSheet, View, Text } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { useStartupLoading } from '../lib/startup';
import { useScreenBack } from '../lib/use-screen-back';
import { RemoriActor } from './remori-actor';
import { theme as t } from '../theme';

export type SkeletonShape = 'home' | 'page' | 'conversation' | 'account' | 'media' | 'list';
// 呼び出し側の互換名を残し、待つときもREMORIを主役にする。
export function LoadingBook({ frameMs, reveal = false }: { frameMs?: number; reveal?: boolean }) {
  return <View testID="loading-book" pointerEvents="none" style={{ width: 260, maxWidth: '100%', alignItems: 'center', gap: 20, opacity: reveal ? 0 : 1 }}>
    <Text style={{ fontFamily: t.font.ja, fontSize: 23, lineHeight: 36, color: t.color.ink, textAlign: 'center' }}>ひらいているよ</Text>
    <RemoriActor pose="normal" width={242} height={242} decorative active={!reveal && frameMs === undefined} priority={30} />
    <View aria-hidden style={{ flexDirection: 'row', gap: 10 }}>{[0, 1, 2].map(i => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.color.action }} />)}</View>
  </View>;
}

export function ScreenSkeleton({ shape = 'page', frameMs, reveal = false }: { shape?: SkeletonShape; book?: boolean; frameMs?: number; reveal?: boolean }) {
  return <View testID={`skeleton-${shape}`} accessibilityLabel="REMORIがひらいているよ" accessibilityState={{ busy: true }} aria-busy style={[s.screen, { justifyContent: 'center', alignItems: 'center' }]}>

    <LoadingBook frameMs={frameMs} reveal={reveal} />
  </View>;
}

// 300ms以内は待ち姿を出さない。読み込みが終わったら中身へ移る。
export function LoadingGate({ loading, children, shape = 'page', book = true }: PropsWithChildren<{ loading: boolean; shape?: SkeletonShape; book?: boolean }>) {
  useScreenBack(undefined, Platform.OS === 'android' && loading);
  const [shown, setShown] = useState(false), reduced = useReducedMotion();
  const startup = useStartupLoading(loading);
  const fade = useSharedValue(1);
  useEffect(() => {
    if (startup) return;
    if (loading) {
      fade.set(1);
      const timer = setTimeout(() => setShown(true), 300);
      return () => clearTimeout(timer);
    }
    fade.set(withTiming(0, { duration: reduced ? 0 : 260 }));
    const timer = setTimeout(() => setShown(false), reduced ? 0 : 260);
    return () => clearTimeout(timer);
  }, [fade, loading, reduced, startup]);
  const dissolve = useAnimatedStyle(() => ({ opacity: fade.value }));
  return <View style={s.gate}>
    {!loading && children}
    {!startup && shown && <Animated.View pointerEvents={loading ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, dissolve]}><ScreenSkeleton shape={shape} book={book} reveal={!loading} /></Animated.View>}
  </View>;
}
export function LoadingScreen({ shape, book = true }: { shape?: SkeletonShape; book?: boolean }) { return <LoadingGate loading shape={shape} book={book} />; }
const s = StyleSheet.create({
  gate: { flex: 1, backgroundColor: t.color.background },
  screen: { flex: 1, width: '100%', maxWidth: 430, alignSelf: 'center', backgroundColor: t.color.background, padding: 28, gap: 16 },
});
