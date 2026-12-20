import { Children, createContext, useEffect, type PropsWithChildren } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useReducedMotion } from '../lib/use-reduced-motion';

export const motionDuration = { bow: 600, offer: 240, open: 720, page: 220, close: 560, exchange: 640, nod: 600, think: 600, hop: 600, profile: 220 } as const;
export type CharacterGesture = 'bow' | 'nod' | 'think' | 'hop' | 'profile';
export function CharacterMotion({ children, gesture = 'nod', trigger = gesture, style }: PropsWithChildren<{ gesture?: CharacterGesture; trigger?: unknown; style?: StyleProp<ViewStyle> }>) {
  const reduced = useReducedMotion(), phase = useSharedValue(1);
  useEffect(() => {
    if (reduced) { phase.set(1); return; }
    phase.set(0); phase.set(withTiming(1, { duration: motionDuration[gesture], easing: Easing.inOut(Easing.quad) }));
    return () => cancelAnimation(phase);
  }, [gesture, phase, reduced, trigger]);
  const movement = useAnimatedStyle(() => ({
    opacity: gesture === 'profile' ? phase.value : 1,
    transform: [
      { translateY: gesture === 'profile' ? 6 * (1 - phase.value) : interpolate(phase.value, [0, .5, 1], [0, gesture === 'hop' ? -4 : gesture === 'think' ? 0 : 3, 0]) },
      { rotate: `${gesture === 'think' ? interpolate(phase.value, [0, .5, 1], [0, 1, 0]) : 0}deg` },
    ],
  }));
  return <Animated.View style={[style, movement]}>{children}</Animated.View>;
}
const EntranceOrder = createContext(0);
export function Entrance({ children, style }: PropsWithChildren<{ index?: number; from?: 'left' | 'right' | 'bottom'; style?: StyleProp<ViewStyle> }>) {
  // 1030_03：カード全体の入場移動は重ねず、REMORIか本のしぐさだけを見せる。
  return <View style={style}>{children}</View>;
}
export function Stagger({ children }: PropsWithChildren) {
  // キャラクターの会釈に入場移動を重ねず、カード・写真にだけ順番を渡す。
  return Children.toArray(children).map((child, index) => <EntranceOrder.Provider key={(typeof child === 'object' && 'key' in child ? child.key : null) ?? index} value={index}>{child}</EntranceOrder.Provider>);
}
