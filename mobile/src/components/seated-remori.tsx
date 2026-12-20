import { memo, useEffect, useId, useState } from 'react';
import { Image } from 'expo-image';
import { Keyboard, StyleSheet, View } from 'react-native';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import Animated, { cancelAnimation, Easing, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { IdleBlink, useExpressionClock } from './remori-expression';
import { useSceneMotion } from '../lib/use-scene-motion';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { talkColor } from './talk-night';

// 1030_08の1・3・4だけ。聞く姿は1を小さく傾ける（2は使わない）。
const frames = {
  normal: require('../../assets/remori/seated/normal.webp'),
  speak: require('../../assets/remori/seated/speak.webp'),
  blink: require('../../assets/remori/seated/blink.webp'),
};
export const SeatedRemori = memo(function SeatedRemori({ listening = false, speaking = false, happy = false, trigger, memoryWeight, compact = false }: {
  listening?: boolean; speaking?: boolean; happy?: boolean; trigger?: unknown; memoryWeight?: SharedValue<number>; compact?: boolean;
}) {
  const reduced = useReducedMotion(), moving = useSceneMotion(true, 10);
  const expression = happy ? 'smile' : speaking ? 'speak' : 'idle';
  const clock = useExpressionClock(moving, expression, trigger, 0);
  const joy = useSharedValue(0), nod = useSharedValue(1);
  const gradient = useId().replace(/:/g, '');
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  const size = keyboard ? 100 : compact ? 142 : 184;
  useEffect(() => {
    cancelAnimation(joy);
    joy.set(withTiming(happy ? 1 : 0, { duration: reduced ? 0 : 850, reduceMotion: ReduceMotion.Never }));
    return () => cancelAnimation(joy);
  }, [happy, reduced, joy]);
  useEffect(() => {
    cancelAnimation(nod); nod.set(1);
    if (moving && listening) { nod.set(0); nod.set(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.Never })); }
    return () => cancelAnimation(nod);
  }, [listening, moving, trigger, nod]);
  const body = useAnimatedStyle(() => ({ transformOrigin: '50% 90%', transform: [
    { rotate: `${moving && listening ? interpolate(nod.value, [0, .4, 1], [0, -1.5, -.6]) : 0}deg` },
    { translateY: moving ? interpolate(nod.value, [0, .4, 1], [0, 2, 0]) + (memoryWeight?.value ?? 0) * 2 : 0 },
  ] }));
  const mouth = useAnimatedStyle(() => ({ opacity: moving && speaking && !happy ? interpolate(clock.value, [0, .35, .6, .9, 1.3, 1.6, 2, 2.3, 3, 18], [0, 0, 1, 0, 0, 1, 0, 1, 0, 0]) : 0 }));
  const light = useAnimatedStyle(() => ({
    opacity: .58 + (moving && !happy ? Math.sin(clock.value * Math.PI / 5) * .05 : 0) + joy.value * .3,
    transform: [{ scaleX: 1 + joy.value * (reduced ? 0 : .65) }, { scaleY: 1 + joy.value * (reduced ? 0 : .6) }],
  }));
  // 4の閉じた目だけを上下反転してうれしい目にする。同じ座り絵の肌なので継ぎ目を作らない。
  const smile = useAnimatedStyle(() => ({ opacity: joy.value }));
  return <View testID="seated-remori" accessible accessibilityLabel="REMORI" style={{ width: size + 80, height: size + 8, alignSelf: 'center' }}>
    <Animated.View testID="talk-footlight" pointerEvents="none" style={[{ position: 'absolute', left: 8, bottom: -10, width: size + 64, height: 54 }, light]}>
      <Svg width="100%" height="100%" viewBox="0 0 300 70"><Defs><RadialGradient id={gradient}><Stop offset="0" stopColor={talkColor.warm} stopOpacity=".75"/><Stop offset=".42" stopColor={talkColor.warm} stopOpacity=".24"/><Stop offset="1" stopColor={talkColor.warm} stopOpacity="0"/></RadialGradient></Defs><Ellipse cx="150" cy="35" rx="150" ry="35" fill={`url(#${gradient})`}/></Svg>
    </Animated.View>
    <Animated.View testID="seated-remori-motion" pointerEvents="none" style={[{ width: size, height: size, alignSelf: 'center' }, body]}>
      <Image source={frames.normal} contentFit="contain" transition={0} style={StyleSheet.absoluteFill}/>
      <Animated.View testID="seated-remori-speak" style={[StyleSheet.absoluteFill, mouth]}><Image source={frames.speak} contentFit="contain" transition={0} style={StyleSheet.absoluteFill}/></Animated.View>
      {!happy && <IdleBlink source={frames.blink} closed clock={clock} testID="seated-remori-blink"/>}
      <Animated.View testID="seated-remori-smile" style={[StyleSheet.absoluteFill, smile]}>
        <Image source={frames.blink} contentFit="contain" transition={0} style={StyleSheet.absoluteFill}/>
        {[{ x: .306, y: .386 }, { x: .588, y: .41 }].map((eye, i) => <View key={i} style={{ position: 'absolute', left: size * eye.x, top: size * eye.y, width: size * .09, height: size * .044, overflow: 'hidden', transform: [{ scaleY: -1 }] }}><Image source={frames.blink} contentFit="contain" transition={0} style={{ position: 'absolute', width: size, height: size, left: -size * eye.x, top: -size * eye.y }}/></View>)}
      </Animated.View>
    </Animated.View>
  </View>;
});
