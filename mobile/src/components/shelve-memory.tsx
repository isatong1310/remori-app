import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { cancelAnimation, Easing, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from './journey-ui';
import { RemoriActor } from './remori-actor';
import { useSceneMotion } from '../lib/use-scene-motion';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { useTextLayout } from '../lib/text-layout';
import { theme as t } from '../theme';

// 通信成功後だけ。写真がページに収まってからREMORIが笑う。同時には動かさない。
export function ShelveMemory({ title, date, photo }: { title: string; date: string; photo?: string }) {
  const [settled, setSettled] = useState(false);
  const started = useRef(false);
  const reduced = useReducedMotion();
  const moving = useSceneMotion(!settled, 20), progress = useSharedValue(1);
  const { largeText } = useTextLayout();
  const wideCaption = largeText || title.length > 18;
  useEffect(() => {
    cancelAnimation(progress);
    if (reduced || (!moving && started.current)) { progress.set(1); setSettled(true); }
    else if (moving && !settled) {
      started.current = true;
      progress.set(0);
      progress.set(withTiming(1, { duration: 2400, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.Never }, finished => {
        if (finished) scheduleOnRN(setSettled, true);
      }));
    }
    return () => cancelAnimation(progress);
  }, [moving, progress, reduced, settled]);
  const move = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(progress.value, [0, .3, 1], [-54, -42, 0]) }, { rotate: `${(1 - progress.value) * 5}deg` }, { scale: 1 + (1 - progress.value) * .08 }],
    opacity: interpolate(progress.value, [0, .2, 1], [0, 1, 1]),
  }));
  return <View testID="shelve-memory" style={{ gap: 20 }}>
    <View style={{ alignItems: 'center', gap: 8 }}>
      <RemoriActor pose="normal" expression="smile" width={144} height={144} decorative active={settled} />
      <Text style={{ fontSize: 18, lineHeight: 29, textAlign: 'center' }}>ぼくも忘れないように、{'\n'}本の中にも記録しておくね。</Text>
    </View>
    <View testID="open-memory-book" style={s.book}>
      <View accessible={false} pointerEvents="none" style={s.binding} />
      <View style={s.spread}>
        <View pointerEvents="none" aria-hidden style={s.leftPage}>
          <Animated.View testID="shelve-page" style={[s.photo, move]}>
            {photo && <Image source={{ uri: photo }} contentFit="cover" style={{ width: '100%', aspectRatio: 1 }} />}
          </Animated.View>
        </View>
        <View style={s.rightPage}>
          <Text style={{ fontSize: 11, lineHeight: 19, color: t.color.muted }}>REMORIと話した思い出</Text>
          {!wideCaption && <Text style={{ fontSize: 18, lineHeight: 27 }}>{title}</Text>}
          <Text style={{ fontSize: 11, lineHeight: 19, color: t.color.muted }}>{date}</Text>
        </View>
      </View>
    </View>
    {wideCaption && <Text accessibilityRole="header" style={{ fontSize: 20, lineHeight: 32, textAlign: 'center' }}>{title}</Text>}
    <Text accessibilityLiveRegion="polite" style={{ textAlign: 'center', color: t.color.action }}>本棚に、また会える思い出がひとつ。</Text>
  </View>;
}
const s = StyleSheet.create({
  book: { minHeight: 200, paddingVertical: 24, borderWidth: 1, borderColor: t.color.line, borderRadius: 18, backgroundColor: t.color.surface },
  binding: { position: 'absolute', left: '50%', top: 16, bottom: 16, width: 1, backgroundColor: t.color.line },
  spread: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 24 },
  leftPage: { width: '44%' },
  rightPage: { flex: 1, gap: 6 },
  photo: { padding: 5, borderWidth: 1, borderColor: t.color.line, backgroundColor: t.color.surface, borderRadius: 2 },
});
