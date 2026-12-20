import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Ellipse } from 'react-native-svg';
import Animated, { cancelAnimation, Easing, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { useSceneMotion } from '../lib/use-scene-motion';
import { feedback } from '../lib/feedback';
import type { CharacterGesture } from './motion';
import { ExpressionFrame, IdleBlink, useExpressionClock, type RemoriExpression } from './remori-expression';

export const remoriPoses = {
  normal: require('../../assets/remori/premium/normal.webp'), happy: require('../../assets/remori/happy.webp'),
  nod: require('../../assets/remori/nod.webp'), think: require('../../assets/remori/think.webp'),
  remember: require('../../assets/remori/remember.webp'), cherish: require('../../assets/remori/cherish.webp'),
  book: require('../../assets/remori/book.webp'), welcome: require('../../assets/remori/welcome.png'),
  night: require('../../assets/remori/night.png'), wantsToTalk: require('../../assets/remori/wants-to-talk.png'),
  asksName: require('../../assets/remori/asks-name.png'), completedBook: require('../../assets/remori/completed-book.png'),
  // 声で話しているあいだ（10/24 ChatGPTの絵・社長がたのんだ）
  listening: require('../../assets/remori/listening.webp'),
  pointsDown: require('../../assets/remori/premium/points-down.webp'),
};
export type RemoriPose = keyof typeof remoriPoses;
// まばたき（10/24 ChatGPTの絵・元の絵にぴったり重ねて調整済み）：半分 → 閉じる → 半分 → 開く。絵がある姿勢だけ
const blinkFrames: Partial<Record<RemoriPose, [number, number]>> = {
  normal: [require('../../assets/remori/normal-blink-half.webp'), require('../../assets/remori/normal-blink-closed.webp')],
  welcome: [require('../../assets/remori/welcome-blink-half.webp'), require('../../assets/remori/welcome-blink-closed.webp')],
  pointsDown: [require('../../assets/remori/normal-blink-half.webp'), require('../../assets/remori/normal-blink-closed.webp')],
};
const BLINK_STEPS: (0 | 1 | 2)[] = [1, 2, 1, 0];
function useBlink(pose: RemoriPose, moving: boolean, touch: number, gesture: CharacterGesture, trigger: unknown) {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  useEffect(() => {
    if (!moving || !blinkFrames[pose]) return;
    let timer: ReturnType<typeof setTimeout>;
    const next = (index: number) => {
      if (index >= BLINK_STEPS.length) { timer = setTimeout(() => next(0), 2800 + Math.random() * 3200); return; }
      setStep(BLINK_STEPS[index]);
      timer = setTimeout(() => next(index + 1), index === 1 ? 90 : 60);
    };
    timer = setTimeout(() => next(0), 1600 + Math.random() * 2400);
    // 止めるとき・姿勢が変わるときは、目を開いた絵に戻す
    return () => { clearTimeout(timer); setStep(0); };
  }, [moving, pose, touch, gesture, trigger]);
  return step;
}

export const RemoriActor = memo(function RemoriActor({ pose = 'normal', width = 180, height = width, gesture = 'nod', expression = 'idle', trigger, active = true, priority = 0, onTouch, testID = 'remori-actor', children, decorative = false, accessibilityHint, memoryWeight }: {
  pose?: RemoriPose; width?: number; height?: number; gesture?: CharacterGesture; trigger?: unknown; active?: boolean;
  priority?: number; onTouch?: () => void; testID?: string; children?: ReactNode; decorative?: boolean; accessibilityHint?: string; memoryWeight?: SharedValue<number>;
  expression?: RemoriExpression;
}) {
  const reduced = useReducedMotion();
  const moving = useSceneMotion(active, priority);
  const idle = useSharedValue(0), action = useSharedValue(1);
  const [touch, setTouch] = useState(0);
  const expressive = pose === 'normal' || pose === 'pointsDown';
  const clock = useExpressionClock(moving && expressive, expression, trigger, touch);
  // 反応が始まったらまばたきの待ち時間を数え直し、うなずきに重ねない。
  const blink = useBlink(pose, moving && !expressive, touch, gesture, trigger);
  const frames = blinkFrames[pose];
  const lastTouch = useRef(0);
  useEffect(() => {
    cancelAnimation(idle); idle.set(0);
    // OS設定の変更はuseReducedMotionで監視済み。Reanimatedの起動時キャッシュで再開を妨げない。
    if (moving && !expressive) idle.set(withRepeat(withTiming(1, { duration: 12000, easing: Easing.linear, reduceMotion: ReduceMotion.Never }), -1, false, undefined, ReduceMotion.Never));
    return () => cancelAnimation(idle);
  }, [idle, moving, expressive]);
  useEffect(() => {
    cancelAnimation(action); action.set(1);
    if (moving && !expressive) { action.set(0); action.set(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.Never })); }
    return () => cancelAnimation(action);
  }, [action, gesture, moving, pose, touch, trigger, expressive]);
  const body = useAnimatedStyle(() => {
    const weight = reduced ? 0 : memoryWeight?.value ?? 0;
    // まばたきの絵がある姿勢は目だけ。ほかは静かな呼吸。反応中は呼吸を止める。
    const breath = expressive
      ? expression === 'idle' && clock.value >= 1 && clock.value <= 7 ? Math.sin((clock.value - 1) / 6 * Math.PI * 2) : 0
      : frames || action.value < 1 ? 0 : Math.sin(idle.value * Math.PI * 4);
    const hop = gesture === 'hop' || (touch > 0 && touch % 3 === 1);
    return { transformOrigin: '50% 92%', transform: [
      { translateY: weight * 3 + interpolate(action.value, [0, .35, .7, 1], [0, hop ? -5 : 3, 1, 0]) },
      { rotate: `${interpolate(action.value, [0, .35, .7, 1], [0, gesture === 'think' ? -2 : 1, 0, 0])}deg` },
      { scaleX: 1 + weight * .025 - breath * .004 },
      { scaleY: 1 - weight * .012 + breath * .008 },
    ] };
  });
  const shadow = useAnimatedStyle(() => ({
    opacity: interpolate(action.value, [0, .18, .43, .7, 1], [.16, .2, .1, .18, .16]) + (reduced ? 0 : memoryWeight?.value ?? 0) * .12,
    transform: [{ scaleX: interpolate(action.value, [0, .18, .43, .7, 1], [1, 1.06, .88, 1.03, 1]) + (reduced ? 0 : memoryWeight?.value ?? 0) * .12 }],
  }));
  const artwork = <>
    <Animated.View testID={`${testID}-shadow`} pointerEvents="none" style={[s.shadow, shadow]}><Svg width="100%" height="100%" viewBox="0 0 100 20" preserveAspectRatio="none"><Ellipse cx="50" cy="10" rx="50" ry="10" fill="#826a4d" /></Svg></Animated.View>
    <Animated.View testID={`${testID}-motion`} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'transparent' }, body]}>
      <Image source={remoriPoses[pose]} contentFit="contain" transition={reduced || !moving ? 0 : { duration: 160, effect: 'cross-dissolve' }} style={StyleSheet.absoluteFill} />
      {/* まばたきの絵は先に読んでおき、出すときだけ不透明にする（読み込みのちらつきを出さない） */}
      {frames?.map((frame, index) => expressive
        ? expression === 'idle' && <IdleBlink key={index} source={frame} closed={index === 1} clock={clock} pointingSize={pose === 'pointsDown' ? { width, height } : undefined} testID={`${testID}-blink-${index}`} />
        : <Image key={index} source={frame} contentFit="contain" transition={0} style={[StyleSheet.absoluteFill, { opacity: blink === index + 1 ? 1 : 0 }]} />)}
      {expressive && <ExpressionFrame frame={pose === 'pointsDown' ? 'hand' : expression === 'idle' ? 'ear' : expression} clock={clock} expression={expression} moving={moving} reduced={reduced} testID={`${testID}-expression`} />}
      {children}
    </Animated.View>
  </>;
  if (decorative) return <View testID={testID} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width, height, alignSelf: 'center' }}>{artwork}</View>;
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel="REMORIにさわる" accessibilityHint={accessibilityHint} onPress={() => {
    if (Date.now() - lastTouch.current < 760) return;
    lastTouch.current = Date.now(); setTouch(value => value + 1); onTouch?.(); feedback('touch');
  }} style={{ width, height, alignSelf: 'center' }}>{artwork}</Pressable>;
});
const s = StyleSheet.create({ shadow: { position: 'absolute', left: '29%', width: '42%', top: '91%', height: '5%', backgroundColor: 'transparent' } });
