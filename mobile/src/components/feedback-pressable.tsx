import { useEffect, useState } from 'react';
import { Pressable as NativePressable, StyleSheet, type PressableProps } from 'react-native';
import Animated, { cancelAnimation, interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { feedback, type FeedbackName } from '../lib/feedback';
import { useReducedMotion } from '../lib/use-reduced-motion';

const AnimatedPressable = Animated.createAnimatedComponent(NativePressable);
export type FeedbackPressableProps = PressableProps & { sound?: FeedbackName | false; primary?: boolean; tone?: 'red' | 'white' };
export function Pressable({ children, style, disabled, onPressIn, onPressOut, onPress, sound, primary = false, tone, ...props }: FeedbackPressableProps) {
  const reduced = useReducedMotion(), progress = useSharedValue(0);
  const [pressed, setPressed] = useState(false);
  const state = { pressed: pressed && !disabled, hovered: false };
  const base = StyleSheet.flatten(typeof style === 'function' ? style(state) : style);
  const red = tone === 'red' || base?.backgroundColor === '#c91e28';
  const white = tone === 'white' || (!red && !!base?.borderWidth && ['#fff', '#ffffff', '#fffefc'].includes(String(base?.backgroundColor)));
  const normal = red ? '#C91E28' : String(base?.backgroundColor ?? 'transparent');
  // 背景色がない（undefined）ときは 'transparent' を渡す。undefined のままだと、前に付いた色が消えずに残る（日付の選び直しで前の日が赤いままだった）
  const plain = base?.backgroundColor ?? 'transparent';
  const motion = useAnimatedStyle(() => ({
    transform: [...(base?.transform && Array.isArray(base.transform) ? base.transform : []), { scale: disabled || reduced ? 1 : 1 - .03 * progress.value }],
    backgroundColor: disabled ? plain : red || white ? interpolateColor(progress.value, [0, 1], [normal, red ? '#A9151F' : '#F7F2EA']) : plain,
  }), [base?.transform, disabled, reduced, red, white, normal, plain]);
  const shade = useAnimatedStyle(() => ({ opacity: red || white || disabled ? 0 : progress.value * .065 }));
  useEffect(() => { if (disabled) { cancelAnimation(progress); progress.set(0); } }, [disabled, progress]);
  const selection = props.accessibilityRole === 'checkbox' || props.accessibilityRole === 'radio' || props.accessibilityState?.selected !== undefined;
  return <AnimatedPressable {...props} aria-checked={props.accessibilityState?.checked} aria-selected={props.accessibilityState?.selected} aria-expanded={props.accessibilityState?.expanded} aria-busy={props.accessibilityState?.busy} disabled={disabled} style={[base, motion]}
    onPressIn={event => { if (disabled) return; setPressed(true); progress.set(1); onPressIn?.(event); }}
    onPressOut={event => { setPressed(false); progress.set(withTiming(0, { duration: reduced ? 0 : 120 })); onPressOut?.(event); }}
    onPress={event => { if (disabled || !onPress) return; if (sound !== false) feedback(sound ?? (selection ? 'select' : 'tap'), primary); onPress(event); }}>
    {typeof children === 'function' ? children(state) : children}
    <Animated.View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { backgroundColor: '#332d2b', borderRadius: base?.borderRadius ?? 0 }, shade]} />
  </AnimatedPressable>;
}
