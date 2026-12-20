import { useEffect, type ComponentProps, type PropsWithChildren, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router, useNavigation } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Day from './journey-ui';
import { Pressable } from './feedback-pressable';
import { talkColor as c, useTalkNight } from './talk-night';
import { theme as t } from '../theme';
import { useScreenBack } from '../lib/use-screen-back';
import { useBookshelfNavigation } from '../lib/bookshelf-navigation';
import { useTextLayout } from '../lib/text-layout';
import { useFeedbackEvent } from '../lib/feedback';
import { useReducedMotion } from '../lib/use-reduced-motion';
import Animated, { cancelAnimation, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

// 会話のProviderの中だけ変える。会話の記録・本棚などの共用部品は元のまま。
export function Text({ style, ...props }: ComponentProps<typeof Day.Text>) {
  const night = useTalkNight();
  const color = StyleSheet.flatten(style)?.color;
  const ink = color === t.color.muted ? c.muted : color === t.color.action ? '#ffb2ae' : c.ink;
  return <Day.Text {...props} style={[style, !!night && { color: !color || [t.color.ink, t.color.muted, t.color.action].includes(color as never) ? ink : color }]}/>;
}
export function Note({ children }: PropsWithChildren) { return <Text style={{ fontSize: 12, lineHeight: 20.4, textAlign: 'center', color: t.color.muted }}>{children}</Text>; }
export function ErrorLine({ children }: PropsWithChildren) {
  useFeedbackEvent('error', children);
  return children ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: t.color.action, fontSize: 14, lineHeight: 23.8 }}>{children}</Text> : null;
}
export function Pouch(props: ComponentProps<typeof Day.Pouch>) {
  return useTalkNight() ? <View style={{ gap: 6, paddingVertical: 12 }}>{props.children}</View> : <Day.Pouch {...props}/>;
}
export function SoftWords({ children }: PropsWithChildren) {
  const opacity = useSharedValue(0), reduced = useReducedMotion();
  useEffect(() => {
    opacity.set(withTiming(1, { duration: reduced ? 120 : 360, reduceMotion: ReduceMotion.Never }));
    return () => cancelAnimation(opacity);
  }, [opacity, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={style}>{children}</Animated.View>;
}
export function FormCard(props: ComponentProps<typeof Day.FormCard>) {
  return useTalkNight() ? <View style={{ gap: 12, paddingVertical: 16 }}>{props.children}</View> : <Day.FormCard {...props}/>;
}
export function Field({ label, style, ...props }: ComponentProps<typeof Day.Field>) {
  const night = useTalkNight();
  if (!night) return <Day.Field label={label} style={style} {...props}/>;
  return <View style={{ gap: 8, flexShrink: 1 }}><Text style={{ fontSize: 14 }}>{label}</Text><TextInput accessibilityLabel={label} keyboardAppearance="dark" placeholderTextColor={c.muted} {...props} style={[nightInput, { padding: 14, minHeight: 56, borderWidth: 1, borderColor: c.input, borderRadius: 12, fontSize: 16, fontFamily: t.font.ja }, style]}/></View>;
}
export function Button(props: ComponentProps<typeof Day.Button>) {
  const night = useTalkNight();
  if (!night) return <Day.Button {...props}/>;
  const { children, onPress, disabled, busy, secondary, sound } = props;
  const blocked = disabled || busy || night.leaving;
  return <Pressable sound={sound} primary={!secondary} tone={secondary ? night.trip ? undefined : 'white' : 'red'} accessibilityRole="button" accessibilityLabel={typeof children === 'string' ? children : undefined} accessibilityState={{ disabled: blocked, busy }} disabled={blocked} onPress={onPress} style={{ minHeight: secondary ? 48 : 56, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 12, borderWidth: secondary ? 1 : 0, borderColor: c.input, backgroundColor: blocked ? c.disabled : secondary ? c.surface : c.action, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 12 }}>
    <Text style={{ flexShrink: 1, fontSize: secondary ? 16 : 17, color: blocked ? c.muted : c.ink, textAlign: 'center' }}>{children}</Text>{!secondary && <Text>→</Text>}
  </Pressable>;
}
export function TextButton({ children, ...props }: ComponentProps<typeof Day.TextButton>) {
  const night = useTalkNight();
  if (!night) return <Day.TextButton {...props}>{children}</Day.TextButton>;
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: props.disabled }} {...props} style={{ minHeight: 44, paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', opacity: props.disabled && !night.trip ? .5 : 1 }}><Text style={{ fontSize: 13, lineHeight: 22, color: c.muted, textDecorationLine: 'underline' }}>{children}</Text></Pressable>;
}
export function Steps({ current }: { current: number }) {
  return <View accessible accessibilityLabel={`現在の段階：${['選ぶ', '話す', '結ぶ'][current]}`} style={{ flexDirection: 'row', gap: 18, justifyContent: 'center', paddingVertical: 6 }}>
    {['選ぶ', '話す', '結ぶ'].map((label, index) => <Text key={label} style={{ fontSize: 13, lineHeight: 21, color: index === current ? c.ink : c.muted, textDecorationLine: index === current ? 'underline' : 'none' }}>{label}</Text>)}
  </View>;
}
export function Screen({ title, subtitle, onBack, children, footer, scrollRef, onContentSizeChange, showBook = true, blockBack = false, scene }: ComponentProps<typeof Day.Screen> & { scene?: ReactNode }) {
  const night = useTalkNight();
  const stack = useNavigation();
  const showBooks = useBookshelfNavigation(), insets = useSafeAreaInsets();
  const { largeText } = useTextLayout();
  const blocked = blockBack || !!night?.leaving;
  const back = () => { void night?.leave(onBack ?? (() => router.replace('/'))); };
  useScreenBack(back, blocked);
  // iPhoneの戻るスワイプも一度受け止め、白く戻ってから元の遷移を続ける。
  // SDK57ではRouter同梱のReact Navigationから読み、別のContextを作らない。
  usePreventRemove(!night?.leaving, ({ data }) => {
    if (!blocked) void night?.leave(() => stack.dispatch(data.action));
  });
  const navigation = <View style={s.nav}>
    <Pressable accessibilityRole="button" accessibilityLabel="戻る" accessibilityState={{ disabled: blocked }} disabled={blocked} onPress={back} style={s.navButton}><Text style={{ fontSize: 30 }}>‹</Text></Pressable>
    <View style={{ flex: 1 }}><Text style={{ textAlign: 'center', lineHeight: 23.2 }}>{title}</Text>{subtitle && <Text style={{ fontSize: 12, lineHeight: 18, textAlign: 'center', color: c.muted }}>{subtitle}</Text>}</View>
    {showBook ? <Pressable accessibilityRole="button" accessibilityLabel="本棚" accessibilityState={{ disabled: blocked }} disabled={blocked} onPress={() => void night?.leave(showBooks)} style={s.navButton}><Text style={{ fontSize: 13 }}>本棚</Text></Pressable> : <View style={s.navButton}/>}
  </View>;
  return <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom, backgroundColor: c.background }}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined} keyboardVerticalOffset={Platform.OS === 'android' ? insets.top : 0} style={s.screen}>
    {!largeText && <>{navigation}{scene}</>}
    <ScrollView ref={scrollRef} onContentSizeChange={onContentSizeChange} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} automaticallyAdjustKeyboardInsets={false}>
      {largeText && <>{navigation}{scene}</>}{children}
      {largeText && footer && <View style={s.largeFooter}>{footer}</View>}
    </ScrollView>
    {!largeText && footer && <View style={s.footer}>{footer}</View>}
  </KeyboardAvoidingView></View>;
}
export const nightInput = { color: c.ink, backgroundColor: c.surface };
const s = StyleSheet.create({
  screen: { flex: 1, width: '100%', maxWidth: 430, alignSelf: 'center', overflow: 'hidden' },
  nav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 },
  navButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { flexGrow: 1, gap: 18, paddingHorizontal: 24, paddingTop: 12, paddingBottom: 24 },
  footer: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 16, gap: 10, borderTopWidth: 1, borderColor: '#ffffff16', backgroundColor: c.background },
  largeFooter: { gap: 10, paddingVertical: 16 },
});
