import { StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { theme as t } from '../theme';

// 0–240 差し出す、240–520 手前へ、520–720 左の背を軸に開く。
// 閉じるときは 0–180 表紙、180–420 腕へ、420–560 落ち着く。
export function BookTransition({ phase, closing }: { phase: SharedValue<number>; closing: boolean }) {
  const body = useAnimatedStyle(() => ({
    opacity: closing ? interpolate(phase.value, [0, 420 / 560, 1], [1, 1, 0]) : interpolate(phase.value, [0, 120 / 720, 700 / 720, 1], [0, 1, 1, 0]),
    transform: [
      { translateX: closing ? interpolate(phase.value, [0, 180 / 560, 1], [80, 0, 0]) : interpolate(phase.value, [0, 520 / 720, 1], [0, 0, 80]) },
      { translateY: closing ? interpolate(phase.value, [0, 180 / 560, 420 / 560, 1], [0, 0, 80, 80]) : interpolate(phase.value, [0, 240 / 720, 520 / 720, 1], [80, 72, 0, 0]) },
      { scale: closing ? interpolate(phase.value, [0, 180 / 560, 420 / 560, 1], [1.2, 1.2, .5, .48]) : interpolate(phase.value, [0, 240 / 720, 520 / 720, 1], [.48, .56, 1.2, 1.2]) },
    ],
  }));
  const angle = useDerivedValue(() => closing ? interpolate(phase.value, [0, 180 / 560, 1], [-160, 0, 0]) : interpolate(phase.value, [0, 520 / 720, 1], [0, 0, -160]));
  const cover = useAnimatedStyle(() => ({ transform: [{ perspective: 800 }, { rotateY: `${angle.value}deg` }] }));
  const front = useAnimatedStyle(() => ({ opacity: angle.value > -90 ? 1 : 0 }));
  return <Animated.View pointerEvents="none" testID="book-transition" style={[s.body, body]}>
    <View style={s.layer} />
    <View style={[s.layer, { inset: 3 }]} />
    <Animated.View testID="book-transition-cover" style={[s.layer, { transformOrigin: 'left center' }, cover]}>
      <View style={s.layer} />
      <Animated.View style={[s.layer, { borderLeftWidth: 4, borderLeftColor: t.color.action }, front]} />
    </Animated.View>
  </Animated.View>;
}
const s = StyleSheet.create({ body: { position: 'absolute', top: '28%', alignSelf: 'center', width: 150, height: 108 }, layer: { position: 'absolute', inset: 0, borderWidth: 1, borderColor: t.color.line, borderRadius: 7, backgroundColor: t.color.surface } });
