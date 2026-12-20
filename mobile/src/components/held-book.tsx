import { useEffect, useRef } from 'react';
import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { CharacterMotion } from './motion';
import { useReducedMotion } from '../lib/use-reduced-motion';
export function HeldBook({ bookId, offering }: { bookId?: string; offering: boolean }) {
  const reduced = useReducedMotion(), previous = useRef(bookId), phase = useSharedValue(1), offer = useSharedValue(0);
  useEffect(() => {
    if (reduced) { previous.current = bookId; phase.set(1); return; }
    if (previous.current === bookId) return;
    previous.current = bookId; phase.set(reduced ? 1 : 0);
    if (!reduced) phase.set(withTiming(1, { duration: 640, easing: Easing.linear }));
    return () => cancelAnimation(phase);
  }, [bookId, phase, reduced]);
  useEffect(() => { offer.set(withTiming(offering ? 1 : 0, { duration: reduced ? 0 : offering ? 120 : 560 })); }, [offer, offering, reduced]);
  const exchange = useAnimatedStyle(() => ({ opacity: interpolate(phase.value, [0, 240 / 640, 1], [1, .45, 1]), transform: [{ translateY: interpolate(phase.value, [0, 240 / 640, 1], [0, 4, 0]) }, { scale: interpolate(phase.value, [0, 240 / 640, 1], [1, .94, 1]) }] }));
  const held = useAnimatedStyle(() => ({ opacity: 1 - offer.value }));
  const offered = useAnimatedStyle(() => ({ opacity: offer.value }));
  return <CharacterMotion gesture="bow" style={{ flex: 1, width: '100%', minHeight: 60 }}><Animated.View testID="held-book" style={[{ flex: 1, width: '100%' }, exchange]}>
    <Animated.View style={[StyleSheet.absoluteFill, offered]}><Image source={require('../../assets/remori/normal.webp')} contentFit="contain" style={s.image} /></Animated.View>
    <Animated.View style={[StyleSheet.absoluteFill, held]}><Image source={require('../../assets/remori/book.webp')} contentFit="contain" style={s.image} /></Animated.View>
  </Animated.View></CharacterMotion>;
}
const s = StyleSheet.create({ image: { width: '100%', height: '100%', transform: [{ scale: 1.2 }] } });
