import { useEffect } from 'react';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';

export type RemoriExpression = 'idle' | 'speak' | 'smile';
const images = {
  ear: require('../../assets/remori/premium/ear.webp'),
  hand: require('../../assets/remori/premium/hand.webp'),
  speak: require('../../assets/remori/premium/speak.webp'),
  smile: require('../../assets/remori/premium/smile.webp'),
};

// 一つの時計で呼吸・まばたき・部位の変化を順番にする。口と笑顔は返事ごとに一度だけ。
export function useExpressionClock(enabled: boolean, expression: RemoriExpression, trigger: unknown, touch: number) {
  const clock = useSharedValue(18);
  useEffect(() => {
    cancelAnimation(clock); clock.set(18);
    if (enabled) {
      clock.set(0);
      const timing = withTiming(18, { duration: 18000, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
      clock.set(expression === 'idle' ? withRepeat(timing, -1, false, undefined, ReduceMotion.Never) : timing);
    }
    return () => cancelAnimation(clock);
  }, [clock, enabled, expression, trigger, touch]);
  return clock;
}

export function ExpressionFrame({ frame, clock, expression, moving, reduced, testID }: { frame: keyof typeof images; clock: SharedValue<number>; expression: RemoriExpression; moving: boolean; reduced: boolean; testID: string }) {
  const style = useAnimatedStyle(() => {
    const time = clock.value;
    let opacity = 0;
    if (!moving) return { opacity: reduced && expression === 'smile' ? 1 : 0 };
    if (expression === 'smile') opacity = interpolate(time, [0, 1, 1.8, 18], [0, 0, 1, 1]);
    else if (expression === 'speak') opacity = interpolate(time, [0, 1, 1.45, 1.85, 2.3, 2.75, 3.2, 18], [0, 0, 1, 0, 0, 1, 0, 0]);
    else opacity = interpolate(time, [0, 10, 10.65, 11.05, 11.8, 18], [0, 0, 1, 1, 0, 0]);
    return { opacity };
  });
  return <Animated.View testID={testID} style={[StyleSheet.absoluteFill, style]}><Image accessible={false} source={images[frame]} contentFit="contain" transition={0} style={StyleSheet.absoluteFill} /></Animated.View>;
}

export function IdleBlink({ source, closed, clock, testID, pointingSize }: { source: number; closed: boolean; clock: SharedValue<number>; testID: string; pointingSize?: { width: number; height: number } }) {
  const style = useAnimatedStyle(() => ({ opacity: interpolate(clock.value, closed ? [0, 8, 8.1, 8.19, 8.29, 18] : [0, 7.9, 8, 8.29, 8.39, 18], [0, 0, 1, 1, 0, 0]) }));
  // 指さしは体を差し替えず、既存のまばたきコマの目だけを顔の位置に合わせる。
  // 2枚とも同じ窓で切り出す。通常姿勢の手・紐・輪郭は表示しない。
  return <Animated.View testID={testID} style={[StyleSheet.absoluteFill, style]}>{pointingSize
    ? [{ left: .311, top: .347 }, { left: .595, top: .374 }].map((eye, index) => <View key={index} style={{ position: 'absolute', left: eye.left * pointingSize.width, top: eye.top * pointingSize.height, width: .115 * pointingSize.width, height: .115 * pointingSize.height, borderRadius: pointingSize.width, overflow: 'hidden' }}>
      <Image accessible={false} source={source} contentFit="contain" transition={0} style={{ position: 'absolute', width: pointingSize.width, height: pointingSize.height, left: (.016 - eye.left) * pointingSize.width, top: (.006 - eye.top) * pointingSize.height }} />
    </View>)
    : <Image accessible={false} source={source} contentFit="contain" transition={0} style={StyleSheet.absoluteFill} />}</Animated.View>;
}
