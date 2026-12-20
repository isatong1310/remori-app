import { forwardRef, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedProps, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { G, Path, type PathProps } from 'react-native-svg';
import { talkProgress, type ChatItem } from '../lib/chat';
import { useTextLayout } from '../lib/text-layout';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { tripTalkStage } from '../lib/trip-talk';
import { Text } from './journey-ui';
import { talkColor as c, tripTalkColor as tc } from '../lib/talk-colors';

// 旅の会話は実際に届いた「この旅のあなた」と完了通知で段階を進める。
export function TripTalkProgress({ items, finished = false }: { items: ChatItem[]; finished?: boolean }) {
  const stage = tripTalkStage(items, finished);
  const { largeText } = useTextLayout();
  const labels = ['話す', '確かめる', '結ぶ'];
  return <View testID="trip-talk-progress" accessible accessibilityLabel={`会話の流れ：話す、確かめる、結ぶ。いまは「${labels[stage]}」`} style={{ paddingHorizontal: largeText ? 0 : 18, paddingVertical: 6, gap: 4 }}>
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>{labels.map((label, i) => <View key={label} style={{ flex: 1, gap: 4 }}>
      <Text style={{ textAlign: 'center', fontSize: 12, lineHeight: 20, color: i === stage ? tc.accent : c.muted }}>{i === stage && !largeText ? `いま：${label}` : label}</Text>
      <View style={{ height: i === stage ? 4 : 2, backgroundColor: i <= stage ? tc.accent : c.line }} />
    </View>)}</View>
  </View>;
}
// Animatedが追加するcollapsableはSVGのDOM属性へ渡さない。refはネイティブのPathへ渡す。
const DrawablePath = forwardRef<Path, PathProps & { collapsable?: boolean }>(function DrawablePath(props, ref) {
  const clean = { ...props }; delete clean.collapsable;
  return <Path {...clean} ref={ref} />;
});
const AnimatedPath = Animated.createAnimatedComponent(DrawablePath);
const KNOT = 'M40 25C24-4 2 9 17 27c7 8 15 2 23-2C57-3 80 10 64 27c-7 7-16 3-24-2m0 0c-4 8-7 13-13 18m13-18c4 8 8 13 14 18';
export function TalkProgress({ items, finished = false }: { items: ChatItem[]; finished?: boolean }) {
  const state = talkProgress(items, finished), reduced = useReducedMotion();
  const reach = useSharedValue(state.reach), knot = useSharedValue(state.loop ? 0 : 220);
  const tie = useSharedValue(1), sway = useSharedValue(0);
  useEffect(() => {
    reach.set(withTiming(state.reach, { duration: reduced ? 0 : 650, easing: Easing.bezier(.22,.61,.36,1) }));
    knot.set(withTiming(state.loop ? 0 : 220, { duration: reduced ? 0 : 450 }));
    return () => { cancelAnimation(reach); cancelAnimation(knot); };
  }, [reach, knot, state.reach, state.loop, reduced]);
  useEffect(() => {
    sway.set(0);
    if (!reduced && state.stage === 'approach' && state.replies) sway.set(withSequence(withTiming(-1,{duration:360}),withTiming(.4,{duration:200}),withTiming(0,{duration:240})));
    return () => cancelAnimation(sway);
  }, [reduced, state.stage, state.replies, sway]);
  useEffect(() => {
    tie.set(reduced || !finished ? 1 : 0);
    if (finished && !reduced) tie.set(withTiming(1,{duration:1500,easing:Easing.linear}));
    return () => cancelAnimation(tie);
  }, [finished, reduced, tie]);
  const length = state.loop ? 155.0411 : 174.0092;
  const threadProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - reach.value) }));
  const knotProps = useAnimatedProps(() => ({ strokeDashoffset: knot.value }));
  const threadStyle = useAnimatedStyle(() => ({ transform: [{ translateY: sway.value }] }));
  const knotStyle = useAnimatedStyle(() => ({ transform: [
    { scale: finished ? interpolate(tie.value, [0,.18,.35,.75,1],[1.6,.92,1.05,.99,1]) : 1.6 },
    { rotate: `${finished ? interpolate(tie.value,[0,.18,.35,.75,1],[0,-4,2,-.5,0]) : 0}deg` },
  ] }));
  // 赤い糸は飾り。会話の回数や終わりまでの割合は読み上げにも出さない。
  return <View accessible={false} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.frame}>
    <Animated.View style={[StyleSheet.absoluteFill,{backgroundColor:'transparent'},threadStyle]}>
      <Svg viewBox="0 0 342 40" width="100%" height={36} fill="none" strokeLinecap="round" strokeLinejoin="round">
        {!state.loop && <Path d={KNOT} transform="translate(151 7.5) scale(.5)" stroke="#e5d9c9" strokeWidth={5.2} />}
        <AnimatedPath d={`M2 20 C38 36 57 5 93 19 S132 32 ${state.loop?151:171} 20`} stroke="#fc1a1c" strokeWidth={2.6} strokeDasharray={[length,length]} animatedProps={threadProps} />
        <AnimatedPath d={`M340 20 C304 4 285 35 249 21 S210 8 ${state.loop?191:171} 20`} stroke="#fc1a1c" strokeWidth={2.6} strokeDasharray={[length,length]} animatedProps={threadProps} />
      </Svg>
    </Animated.View>
    {state.loop && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill,{backgroundColor:'transparent'},knotStyle]}>
      <Svg viewBox="0 0 342 40" width="100%" height={36} fill="none" strokeLinecap="round" strokeLinejoin="round"><G transform="translate(151 7.5) scale(.5)"><AnimatedPath d={KNOT} stroke="#fc1a1c" strokeWidth={5.2} strokeDasharray={[220,220]} animatedProps={knotProps} /></G></Svg>
    </Animated.View>}
  </View>;
}
const styles = StyleSheet.create({frame:{width:'100%',maxWidth:320,height:36,alignSelf:'center',marginTop:4}});
