import { useCallback, useEffect, useState, type PropsWithChildren, type ReactNode, type RefObject } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router, useNavigation } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Text } from './talk-ui';
import { talkColor as c, useTalkNight } from './talk-night';
import { Pressable } from './feedback-pressable';
import { useBookshelfNavigation } from '../lib/bookshelf-navigation';
import { useScreenBack } from '../lib/use-screen-back';
import { useTextLayout } from '../lib/text-layout';

// 1つの旅の会話専用。1031_05の読み位置・入力欄を、夜の配色で保つ。
export function TripTalkScreen({ title, subtitle, onBack, blockBack, progress, children, footer, scrollRef, onViewportChange }: PropsWithChildren<{
  title: string; subtitle: string; onBack?: () => void; blockBack: boolean; progress: ReactNode;
  footer: ReactNode; scrollRef: RefObject<ScrollView | null>; onViewportChange: (height?: number) => void;
}>) {
  const insets = useSafeAreaInsets(), books = useBookshelfNavigation();
  const { largeText } = useTextLayout();
  const [keyboard, setKeyboard] = useState(false);
  const night = useTalkNight(), stack = useNavigation();
  const blocked = blockBack || !!night?.leaving;
  const back = () => { if (!blocked) void night?.leave(onBack ?? (() => router.replace('/'))); };
  useScreenBack(back, blocked);
  usePreventRemove(!night?.leaving, ({ data }) => {
    if (!blocked) void night?.leave(() => stack.dispatch(data.action));
  });
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => { setKeyboard(true); onViewportChange(); });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => { show.remove(); hide.remove(); };
  }, [onViewportChange]);
  const viewport = useCallback((event: { nativeEvent: { layout: { height: number } } }) => onViewportChange(event.nativeEvent.layout.height), [onViewportChange]);
  const heading = <View style={s.nav}>
    <Pressable accessibilityRole="button" accessibilityLabel="戻る" disabled={blocked} accessibilityState={{ disabled: blocked }} onPress={back} style={s.navButton}><Image source={require('../../assets/remori/icons/back.svg')} tintColor={c.ink} style={s.icon} /></Pressable>
    <View style={{ flex: 1 }}><Text style={s.title}>{title}</Text>{!keyboard && <Text style={s.date}>{subtitle}</Text>}</View>
    <Pressable accessibilityRole="button" accessibilityLabel="本棚" disabled={blocked} accessibilityState={{ disabled: blocked }} onPress={() => void night?.leave(books)} style={s.navButton}><Image source={require('../../assets/remori/icons/book.svg')} tintColor={c.ink} style={s.icon} /></Pressable>
  </View>;
  return <View testID="trip-talk-screen" style={{ flex: 1, paddingTop: insets.top, paddingBottom: keyboard ? 0 : insets.bottom, backgroundColor: c.background }}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined} keyboardVerticalOffset={Platform.OS === 'android' ? insets.top : 0} style={s.screen}>
      {!largeText && <>{heading}{progress}</>}
      <ScrollView testID="trip-talk-scroll" ref={scrollRef} style={s.scroll} onLayout={viewport} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} automaticallyAdjustKeyboardInsets={false}>
        {largeText && <>{heading}{progress}</>}{children}
        {largeText && footer && <View style={s.largeFooter}>{footer}</View>}
      </ScrollView>
      {!largeText && footer && <View testID="trip-talk-composer" style={s.footer}>{footer}</View>}
    </KeyboardAvoidingView>
  </View>;
}
const s = StyleSheet.create({
  screen: { flex: 1, width: '100%', maxWidth: 430, alignSelf: 'center' },
  nav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 4 },
  navButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 21, height: 21 },
  title: { textAlign: 'center', fontSize: 15, lineHeight: 23 },
  date: { textAlign: 'center', fontSize: 12, lineHeight: 18, color: c.muted },
  scroll: { flex: 1, minHeight: 0 },
  content: { padding: 18, gap: 16, paddingBottom: 24 },
  footer: { paddingHorizontal: 18, paddingVertical: 8, gap: 4, borderTopWidth: 1, borderColor: c.line, backgroundColor: c.background },
  largeFooter: { gap: 6, paddingVertical: 12 },
});
