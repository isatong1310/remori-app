import { useEffect } from 'react';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { theme as t } from '../theme';

// 素材のあわじ結びの位置に糸が集まる。絵の背景を作らず、画面の紙色をそのまま透かす。
export function RemoriKnot({ active = false, frameMs, width = 280 }: { active?: boolean; frameMs?: number; width?: number }) {
  const size = width / 280;
  const reduced = useReducedMotion(), phase = useSharedValue(0);
  useEffect(() => {
    phase.set(frameMs !== undefined ? Math.min(1, frameMs / 900) : withTiming(active ? 1 : 0, { duration: reduced ? 0 : 900 }));
    return () => cancelAnimation(phase);
  }, [active, frameMs, phase, reduced]);
  const left = useAnimatedStyle(() => ({ opacity: interpolate(phase.value, [0, .1, .7, 1], [0, 1, 1, 0]), transform: [{ translateX: phase.value * 75 * size }, { scaleX: 1 - phase.value * .8 }, { rotate: '24deg' }] }));
  const right = useAnimatedStyle(() => ({ opacity: interpolate(phase.value, [0, .1, .7, 1], [0, 1, 1, 0]), transform: [{ translateX: -phase.value * 75 * size }, { scaleX: 1 - phase.value * .8 }, { rotate: '-24deg' }] }));
  const settle = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(phase.value, [0, .7, 1], [1, 1.035, 1]) }] }));
  return <View testID="remori-knot" accessible accessibilityLabel={active ? '赤い糸がREMORIのあわじ結びに結ばれる' : '赤い糸を持って待つREMORI'} style={[s.scene, { width, height: 252 * size }]}>
    <Animated.View style={[s.character, { width: 252 * size, height: 252 * size }, settle]}><Image source={require('../../assets/remori/tying.webp')} contentFit="contain" style={StyleSheet.absoluteFill} /></Animated.View>
    <Animated.View style={[s.tail, { left: 0, top: 144 * size, width: 104 * size }, left]} /><Animated.View style={[s.tail, { right: 0, top: 144 * size, width: 104 * size }, right]} />
  </View>;
}
const s = StyleSheet.create({ scene: { width: 280, height: 252, alignSelf: 'center', backgroundColor: 'transparent' }, character: { width: 252, height: 252, alignSelf: 'center', backgroundColor: 'transparent' }, tail: { position: 'absolute', top: 144, width: 104, height: 3, borderRadius: 2, backgroundColor: t.color.brand } });
