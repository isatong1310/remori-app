import { useEffect } from 'react';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Text } from './talk-ui';
import { useSceneMotion } from '../lib/use-scene-motion';
import { theme as t } from '../theme';

// 待機中はこれ1つを動かす。OSの動きを減らす設定・背景化・画面離脱では止める。
export function TripTalkWaiting({ name, slow, preparing = false }: { name: string; slow: boolean; preparing?: boolean }) {
  const moving = useSceneMotion(true, 10), phase = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(phase); phase.set(0);
    if (moving) phase.set(withRepeat(withTiming(1, { duration: slow ? 5200 : 3600, easing: Easing.linear, reduceMotion: ReduceMotion.Never }), -1, false, undefined, ReduceMotion.Never));
    return () => cancelAnimation(phase);
  }, [phase, moving, slow]);
  const motion = useAnimatedStyle(() => ({ transform: [
    { rotate: `${moving ? Math.sin(phase.value * Math.PI * 2) * (slow ? 2.8 : 1.5) : 0}deg` },
    { translateY: moving ? Math.sin(phase.value * Math.PI * (slow ? 4 : 2)) * 1.8 : 0 },
  ] }));
  return <View testID="trip-talk-waiting" style={s.row}>
    <Animated.View testID="trip-talk-thinking-motion" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[s.actor, motion]}>
      <Image source={require('../../assets/remori/think.webp')} contentFit="contain" style={StyleSheet.absoluteFill} />
    </Animated.View>
    <View style={{ flex: 1, gap: 4 }}><Text style={s.name}>{name}</Text><Text accessibilityLiveRegion="polite" style={s.words}>{preparing ? '写真を一枚ずつ、ゆっくり見ているよ。ちょっと待っててね。' : slow ? 'もう少し、考えてるよ。' : 'きみの話を、たどってるよ。'}</Text></View>
  </View>;
}
const s = StyleSheet.create({ row: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 8 }, actor: { width: 64, height: 64 }, name: { fontSize: 12, lineHeight: 20, color: t.color.muted }, words: { fontSize: 15, lineHeight: 25 } });
