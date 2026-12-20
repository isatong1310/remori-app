import { Entrance, Stagger, type CharacterGesture } from './motion';
import { RemoriActor } from './remori-actor';
import { Pressable } from './feedback-pressable';
import { type PropsWithChildren } from 'react';
import { useFeedbackEvent } from '../lib/feedback';
import { Image } from 'expo-image';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text as NativeText, type TextProps, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme as t } from '../theme';
import { useScreenBack } from '../lib/use-screen-back';
import { useTextLayout } from '../lib/text-layout';

export function Text({ style, ...props }: TextProps) {
  return <NativeText {...props} style={[styles.text, style]} />;
}
export function Heading({ children, centered = false }: PropsWithChildren<{ centered?: boolean }>) {
  return <Text accessibilityRole="header" style={[styles.heading, centered && styles.center]}>{children}</Text>;
}
export function Note({ children }: PropsWithChildren) {
  return <Text style={styles.note}>{children}</Text>;
}
export function ErrorLine({ children }: PropsWithChildren) {
  useFeedbackEvent('error', children);
  return children ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{children}</Text> : null;
}
export function Button({ children, onPress, disabled = false, busy = false, secondary = false }: PropsWithChildren<{ onPress: () => void; disabled?: boolean; busy?: boolean; secondary?: boolean }>) {
  return <Pressable primary={!secondary} tone={secondary ? 'white' : 'red'} accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy }} disabled={disabled || busy} onPress={onPress}
    style={[styles.button, secondary && styles.secondary, (disabled || busy) && styles.disabled]}>
    <Text style={[styles.buttonText, secondary && { color: t.color.indigo }, (disabled || busy) && { color: t.color.muted }]}>{children}</Text>
  </Pressable>;
}
export function TextButton({ children, onPress, disabled = false }: PropsWithChildren<{ onPress: () => void; disabled?: boolean }>) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={styles.textButton}>
    <Text style={[styles.textButtonText, disabled && { color: t.color.muted }]}>{children}</Text>
  </Pressable>;
}
export function Hero({ mood = 'normal', small = false, gesture = 'nod' }: { mood?: 'normal' | 'nod' | 'book' | 'happy'; small?: boolean; gesture?: CharacterGesture }) {
  return <RemoriActor pose={mood} gesture={gesture} width={small ? 170 : 242} height={small ? 154 : 220} />;
}
export function Logo() {
  return <Image source={require('../../assets/remori/logo.webp')} accessibilityLabel="REMORI" contentFit="contain" style={styles.logo} />;
}
export function Card({ children }: PropsWithChildren) {
  return <Entrance style={styles.card}><View accessible={false} style={styles.redThread} />{children}</Entrance>;
}
export function Screen({ title = 'REMORI', subtitle, onBack, children, footer, blockBack = false, footerInScroll = false }: PropsWithChildren<{ title?: string; subtitle?: string; onBack?: () => void; footer?: React.ReactNode; blockBack?: boolean; footerInScroll?: boolean }>) {
  const insets = useSafeAreaInsets();
  useScreenBack(onBack, blockBack);
  const { largeText } = useTextLayout();
  const inlineFooter = largeText || footerInScroll;
  const navigation = <View style={styles.nav}>
    <View style={styles.back}>{onBack && <Pressable onPress={onBack} disabled={blockBack} accessibilityState={{ disabled: blockBack }} accessibilityRole="button" accessibilityLabel="戻る" style={styles.back}><Text style={styles.backText}>‹</Text></Pressable>}</View>
    <View style={styles.navTitle}><Text style={styles.center}>{title}</Text>{subtitle && <Note>{subtitle}</Note>}</View>
    <View style={styles.back} />
  </View>;
  return <SafeAreaView style={styles.safe}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined} keyboardVerticalOffset={Platform.OS === 'android' ? insets.top : 0} style={styles.screen}>
      {!largeText && navigation}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} automaticallyAdjustKeyboardInsets={false}>
        {largeText && <View style={{ marginHorizontal: -24 }}>{navigation}</View>}
        <Stagger>{children}</Stagger>
        {inlineFooter && footer && <View style={[styles.footer, { paddingHorizontal: 0 }]}>{footer}</View>}
      </ScrollView>
      {!inlineFooter && footer && <View style={styles.footer}>{footer}</View>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
export const fieldStyle = StyleSheet.create({
  input: { borderWidth: 1.5, borderColor: t.color.input, borderRadius: 12, padding: 14, minHeight: 56, fontSize: 16, fontFamily: t.font.latin, color: t.color.ink, backgroundColor: t.color.surface },
  label: { fontSize: 14, marginBottom: 8 },
});
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: t.color.background },
  screen: { flex: 1, width: '100%', maxWidth: 430, alignSelf: 'center', backgroundColor: t.color.background },
  nav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 },
  navTitle: { flex: 1 }, back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, backText: { fontSize: 32 },
  content: { flexGrow: 1, gap: t.space.gap, paddingHorizontal: t.space.page, paddingTop: t.space.top, paddingBottom: 24 },
  footer: { paddingHorizontal: 24, paddingTop: 17, paddingBottom: 20, gap: 10, backgroundColor: t.color.background },
  text: { fontFamily: t.font.ja, fontSize: 16, lineHeight: 27.2, color: t.color.ink },
  heading: { fontSize: t.size.title, lineHeight: 37.7, letterSpacing: 0.39 },
  center: { textAlign: 'center' }, note: { textAlign: 'center', fontSize: 12, lineHeight: 20.4, color: t.color.muted },
  error: { color: t.color.action, fontSize: 14, lineHeight: 23.8 },
  button: { minHeight: 56, paddingVertical: 14, paddingHorizontal: 18, backgroundColor: t.color.action, borderTopLeftRadius: 10, borderTopRightRadius: 18, borderBottomLeftRadius: 18, borderBottomRightRadius: 10, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  buttonText: { flexShrink: 1, color: '#ffffff', fontSize: 17, lineHeight: 26, textAlign: 'center' },
  secondary: { backgroundColor: t.color.indigoSoft, borderColor: t.color.indigo, borderWidth: 1.5 }, disabled: { backgroundColor: t.color.disabled },
  textButton: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 }, textButtonText: { color: t.color.action, fontSize: 12, lineHeight: 20 },
  hero: { width: 242, height: 220, alignSelf: 'center' }, logo: { width: 224, height: 62, alignSelf: 'center' },
  card: { backgroundColor: t.color.surface, borderColor: t.color.line, borderWidth: 1, borderRadius: 18, padding: 22, gap: 10 },
  redThread: { height: 3, width: 40, alignSelf: 'center', borderRadius: 2, backgroundColor: t.color.brand, marginTop: -24, marginBottom: 8 },
});
