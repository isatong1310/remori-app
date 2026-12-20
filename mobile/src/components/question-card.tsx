import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { QUESTION_STATES, type KizukiHome } from '../lib/talk';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { theme as t } from '../theme';
import { Pressable } from './feedback-pressable';
import { Text } from './ui';
import { useLifeAnnouncement } from './remori-life';

export function QuestionCard({ item }: { item: KizukiHome['questions'][number] }) {
  const [back, setBack] = useState(false), reduced = useReducedMotion(), phase = useSharedValue(0);
  useEffect(() => { phase.set(withTiming(back ? 1 : 0, { duration: reduced ? 0 : 440 })); return () => cancelAnimation(phase); }, [back, phase, reduced]);
  const frontStyle = useAnimatedStyle(() => ({ transform: [{ perspective: 900 }, { rotateY: `${phase.value * 180}deg` }], opacity: phase.value <= .5 ? 1 : 0 }));
  const backStyle = useAnimatedStyle(() => ({ transform: [{ perspective: 900 }, { rotateY: `${interpolate(phase.value, [0,1], [-180,0])}deg` }], opacity: phase.value >= .5 ? 1 : 0 }));
  useLifeAnnouncement(back ? QUESTION_STATES[item.state] : null);
  return <Pressable sound="select" accessibilityRole="button" accessibilityLabel={`${item.question}。${back ? QUESTION_STATES[item.state] : '問いの状態を見る'}`} accessibilityHint={back ? '押すと問いに戻ります' : '押すとカードが裏返ります'} accessibilityState={{expanded:back}} onPress={() => setBack(value => !value)} style={{ minHeight: 70, borderWidth: 1, borderStyle: 'dashed', borderColor: t.color.gold, borderRadius: 14, backgroundColor: '#fffefc' }}>
    <View style={{position:'relative'}}>
      <Animated.View aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[{padding:16},frontStyle]}><Text>{item.question}</Text><Text style={{color:t.color.action,textAlign:'right'}}>↻</Text></Animated.View>
      <Animated.View aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[{position:'absolute',inset:0,padding:16,justifyContent:'center'},backStyle]}><Text style={{color:t.color.action}}>{QUESTION_STATES[item.state]}</Text></Animated.View>
    </View>
  </Pressable>;
}
