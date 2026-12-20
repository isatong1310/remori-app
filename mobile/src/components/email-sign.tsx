import { Image } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { theme } from '../theme';
import { fieldStyle, Text } from './ui';

const faces = {
  normal: require('../../assets/remori/sign/hold-1.png'),
  medium: require('../../assets/remori/sign/hold-2.png'),
  heavy: require('../../assets/remori/sign/hold-3.png'),
  relief: require('../../assets/remori/sign/relief.png'),
};
export const emailSignReliefMs = 600;

export function EmailSign({ email, onChangeText, busy, relief, onSubmit, compact = false }: {
  email: string; onChangeText: (value: string) => void; busy: boolean; relief: boolean; onSubmit: () => void; compact?: boolean;
}) {
  const reduced = useReducedMotion();
  const mood = relief ? 'relief' : email.length >= 20 ? 'heavy' : email.length >= 10 ? 'medium' : 'normal';
  // 入力欄と絵を重ねない。腕より耳が高い素材なので、手の高さで負marginを付けると頭が隠れる。
  const scale = compact ? 104 / 170 : 1;
  const depth = Math.min(email.length * 0.8, compact ? 12 : 24);
  const sink = useSharedValue(0), tremble = useSharedValue(0), lower = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(sink);
    sink.set(reduced ? 0 : withTiming(depth, { duration: 140 }));
    return () => cancelAnimation(sink);
  }, [depth, reduced, sink]);
  useEffect(() => {
    cancelAnimation(tremble); tremble.set(0);
    if (!reduced && (mood === 'medium' || mood === 'heavy')) {
      tremble.set(withRepeat(withTiming(1, { duration: 280, easing: Easing.linear }), -1, false));
    }
    return () => cancelAnimation(tremble);
  }, [mood, reduced, tremble]);
  useEffect(() => {
    cancelAnimation(lower);
    lower.set(reduced ? 0 : withTiming(relief ? 1 : 0, { duration: 240, easing: Easing.out(Easing.quad) }));
    return () => cancelAnimation(lower);
  }, [lower, reduced, relief]);
  const together = useAnimatedStyle(() => ({ transform: [
    { translateY: reduced ? 0 : sink.value },
    { translateX: reduced ? 0 : interpolate(tremble.value, [0, .25, .75, 1], [0, -.7, .7, 0]) },
  ] }));
  // 送信後の小さな動きも、絵の確保領域へ入力欄が入り込まない範囲にする。
  const board = useAnimatedStyle(() => ({ transform: [{ translateY: reduced ? 0 : lower.value * 4 }] }));

  return <View style={[styles.stage, compact && { paddingBottom: 12 }]}>
    <Text nativeID="email-label" style={fieldStyle.label}>メールアドレス</Text>
    {/* 入力欄を作り直さず動かすので、入力中の選択・貼り付け・フォーカスを保つ。 */}
    <Animated.View testID="email-sign-group" style={together}>
      <Animated.View testID="email-sign-board" style={[styles.board, board]}>
        <TextInput accessibilityLabel="メールアドレス" accessibilityLabelledBy="email-label" style={[fieldStyle.input, styles.input]} value={email} onChangeText={onChangeText} placeholder="you@example.com" placeholderTextColor={theme.color.muted} autoComplete="email" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" editable={!busy} maxLength={254} returnKeyType="send" onSubmitEditing={onSubmit} />
      </Animated.View>
      <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.character, { width: 170 * scale, height: 175 * scale }]}>
        <Image testID={`email-sign-face-${mood}`} source={faces[mood]} contentFit="contain" transition={0} style={[styles.image, { width: 170 * scale, height: 175 * scale }]} />
        {mood === 'heavy' && !reduced && <View testID="email-sign-sweat" style={StyleSheet.absoluteFill}>
          <SweatDrop index={0} scale={scale} /><SweatDrop index={1} scale={scale} /><SweatDrop index={2} scale={scale} />
        </View>}
      </View>
    </Animated.View>
  </View>;
}

function SweatDrop({ index, scale = 1 }: { index: number; scale?: number }) {
  const phase = useSharedValue(0);
  useEffect(() => {
    phase.set(withRepeat(withTiming(1, { duration: 1500, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(phase);
  }, [phase]);
  const falling = useAnimatedStyle(() => {
    const progress = (phase.value + index / 3) % 1;
    return { opacity: interpolate(progress, [0, .12, .65, 1], [0, .8, .8, 0]), transform: [{ translateY: progress * 25 }] };
  });
  return <Animated.View testID={`email-sign-drop-${index}`} style={[styles.drop, { left: (index === 1 ? 142 : 17 + index * 5) * scale, top: (54 + index * 6) * scale }, falling]}>
    <Svg width={7} height={11} viewBox="0 0 7 11"><Path d="M3.5 0C3 3 0 5 0 7.3a3.5 3.5 0 0 0 7 0C7 5 4 3 3.5 0Z" fill="#a6b7cb" /></Svg>
  </Animated.View>;
}

const styles = StyleSheet.create({
  // 最大24pxの沈み込みを確保し、説明文や送信ボタンに重ねない。
  stage: { paddingBottom: 24 },
  board: { zIndex: 1 },
  input: { borderRadius: 8, borderBottomWidth: 3, backgroundColor: theme.color.surface },
  character: { marginTop: 8, width: 170, height: 175, alignSelf: 'center' },
  image: { width: 170, height: 175 },
  drop: { position: 'absolute', width: 7, height: 11 },
});
