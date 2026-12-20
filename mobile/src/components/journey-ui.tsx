import { Entrance, Stagger, type CharacterGesture } from './motion';
import { RemoriActor } from './remori-actor';
import type { RemoriExpression } from './remori-expression';
import { Pressable } from './feedback-pressable';
import type { PropsWithChildren, ReactNode, RefObject } from 'react';
import { memo } from 'react';
import type { SharedValue } from 'react-native-reanimated';
import { Image } from 'expo-image';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Text } from './ui';
import type { FeedbackName } from '../lib/feedback';
import { theme as t } from '../theme';
import { useScreenBack } from '../lib/use-screen-back';
import { useBookshelfNavigation } from '../lib/bookshelf-navigation';
import { useTextLayout } from '../lib/text-layout';
export { Text, Heading, Note, ErrorLine } from './ui';
const icons = { send: require('../../assets/remori/icons/send.svg'), check: require('../../assets/remori/icons/check.svg'), clock: require('../../assets/remori/icons/clock.svg'), book: require('../../assets/remori/icons/book.svg'), calendar: require('../../assets/remori/icons/calendar.svg'), heart: require('../../assets/remori/icons/heart.svg'), pin: require('../../assets/remori/icons/pin.svg'), arrow: require('../../assets/remori/icons/arrow.svg'), plus: require('../../assets/remori/icons/plus.svg'), back: require('../../assets/remori/icons/back.svg') };
export function Icon({ name }: { name: keyof typeof icons }) { return <Image source={icons[name]} style={{ width: 21, height: 21 }} />; }
export function Knot() { return <Image source={require('../../assets/remori/ornaments/red-knot.svg')} style={s.knot} />; }
export const Hero = memo(function Hero({ mood = 'happy', size, gesture, expression, active = true, trigger, memoryWeight }: { active?: boolean; expression?: RemoriExpression; trigger?: unknown; memoryWeight?: SharedValue<number>; gesture?: CharacterGesture; mood?: 'happy' | 'nod' | 'normal' | 'think' | 'cherish' | 'book' | 'remember' | 'asksName' | 'listening'; size?: 'small' | 'tiny' }) {
  const tiny = size === 'tiny', small = size === 'small';
  return <View style={{ width: tiny ? 130 : small ? 200 : 260, height: tiny ? 132 : small ? 165 : 235, alignSelf: 'center', marginTop: 3 }}>
    <View style={{ position: 'absolute', top: tiny ? -5 : -2, left: tiny ? -5 : 9 }}><RemoriActor pose={mood} expression={expression} width={tiny ? 140 : small ? 180 : 242} gesture={gesture ?? (mood === 'think' ? 'think' : 'nod')} active={active} trigger={trigger} memoryWeight={memoryWeight} /></View>
  </View>;
});
export function Pouch({ children, animate = true }: PropsWithChildren<{ animate?: boolean }>) { const Container = animate ? Entrance : View; return <Container style={s.pouch}><Image source={require('../../assets/remori/ornaments/omamori-card.svg')} contentFit="fill" style={StyleSheet.absoluteFill} /><Knot />{children}</Container>; }
export function FormCard({ children }: PropsWithChildren) { return <Entrance style={s.card}>{children}</Entrance>; }
export function Field({ label, ...props }: TextInputProps & { label: string }) { return <View style={{ gap: 8, flexShrink: 1 }}><Text style={{ fontSize: 14 }}>{label}</Text><TextInput accessibilityLabel={label} {...props} style={[s.input, props.style]} /></View>; }
export function Button({ children, onPress, disabled, busy, secondary, sound }: PropsWithChildren<{ onPress: () => void; disabled?: boolean; busy?: boolean; secondary?: boolean; sound?: FeedbackName }>) {
  return <Pressable sound={sound} primary={!secondary} tone={secondary ? 'white' : 'red'} accessibilityRole="button" accessibilityLabel={typeof children === 'string' ? children : undefined} accessibilityState={{ disabled: disabled || busy, busy }} disabled={disabled || busy} onPress={onPress} style={[s.button, secondary && s.secondary, (disabled || busy) && { backgroundColor: t.color.disabled, boxShadow: 'none' }]}>
    <Text style={{ flexShrink: 1, fontSize: secondary ? 16 : 17, color: disabled || busy ? t.color.muted : secondary ? t.color.indigo : '#fff', textAlign: 'center' }}>{children}</Text>{!secondary && <Text style={{ color: disabled || busy ? t.color.muted : '#fff' }}>→</Text>}
  </Pressable>;
}
export function TextButton({ children, onPress, disabled = false }: PropsWithChildren<{onPress: () => void; disabled?: boolean}>) {
  return <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{disabled}} onPress={onPress} style={{minHeight:44,paddingVertical:10,paddingHorizontal:8,alignItems:'center',justifyContent:'center',opacity:disabled?.5:1}}><Text style={{fontSize:13,lineHeight:22,color:t.color.muted,textDecorationLine:'underline'}}>{children}</Text></Pressable>;
}
export function Steps({ current, registration = false }: { current: number; registration?: boolean }) {
  const { largeText } = useTextLayout();
  const labels = registration ? ['日付','誰と','場所','名前'] : ['選ぶ','話す','結ぶ'];
  return <View accessible accessibilityLabel={`現在の段階：${labels[current]}`} style={{flexDirection:'row',flexWrap:largeText?'wrap':'nowrap',alignItems:registration?'center':'flex-start',justifyContent:registration?'flex-start':'center',gap:8,minHeight:registration?28:42,paddingBottom:largeText?12:0}}>
    {labels.map((label,i) => <View key={label} style={{flexDirection:'row',alignItems:'center',gap:8}}>{i>0 && !largeText && (registration ? <View style={{height:1,width:13,backgroundColor:t.color.gold}} /> : <View style={{width:46,height:25,overflow:'hidden'}}><Image source={require('../../assets/remori/ornaments/thread-divider.svg')} contentFit="fill" style={{position:'absolute',width:170,height:30,left:-62,top:-2}} /></View>)}<View style={{paddingHorizontal:registration?7:8,paddingVertical:registration?3:4,borderWidth:1,borderColor:i===current?(registration?t.color.action:'#fc1a1c33'):'transparent',borderRadius:registration?6:7,backgroundColor:i===current?t.color.background:'transparent'}}><Text style={{fontSize:registration?12:13,lineHeight:20.4,color:i===current&&registration?t.color.action:t.color.muted}}>{label}</Text>{!registration&&i===current&&<Image source={require('../../assets/remori/ornaments/red-knot.svg')} style={{alignSelf:'center',marginTop:2,width:26,height:19}} />}</View></View>)}
  </View>;
}
export function Screen({ title, subtitle, onBack, children, footer, scrollRef, onContentSizeChange, showBook = true, blockBack = false, scrollEnabled = true, footerInScroll = false }: PropsWithChildren<{ title: string; subtitle?: string; onBack?: () => void; footer?: ReactNode; scrollRef?: RefObject<ScrollView | null>; onContentSizeChange?: () => void; showBook?: boolean; blockBack?: boolean; scrollEnabled?: boolean; footerInScroll?: boolean }>) {
  const showBooks = useBookshelfNavigation();
  const insets = useSafeAreaInsets();
  useScreenBack(onBack ?? (() => router.replace('/')), blockBack);
  const { largeText } = useTextLayout();
  const inlineFooter = largeText || footerInScroll;
  const navigation = <View style={s.nav}><Pressable accessible={!!onBack} accessibilityRole={onBack ? 'button' : undefined} accessibilityLabel={onBack ? '戻る' : undefined} accessibilityState={{ disabled: !onBack || blockBack }} onPress={onBack} disabled={!onBack || blockBack} hitSlop={10} style={s.navButton}>{onBack && <Icon name="back" />}</Pressable><View style={{ flex: 1 }}><Text style={{ textAlign: 'center', lineHeight: 23.2 }}>{title}</Text>{subtitle && <Text style={{ fontSize: 12, lineHeight: 18, textAlign: 'center', color: t.color.muted }}>{subtitle}</Text>}</View>{showBook?<Pressable accessibilityRole="button" accessibilityLabel="本棚" disabled={blockBack} accessibilityState={{disabled:blockBack}} onPress={() => showBooks()} style={s.navButton}><Icon name="book" /></Pressable>:<View style={s.navButton}/>}</View>;
  return <SafeAreaView style={{ flex: 1, backgroundColor: t.color.background }}><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined} keyboardVerticalOffset={Platform.OS === 'android' ? insets.top : 0} style={s.screen}>
    {!largeText && navigation}
    <ScrollView scrollEnabled={scrollEnabled} ref={scrollRef} onContentSizeChange={onContentSizeChange} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} automaticallyAdjustKeyboardInsets={false}>{largeText && <View style={{ marginHorizontal: -24 }}>{navigation}</View>}<Stagger>{children}</Stagger>{inlineFooter && footer && <View style={[s.footer, { paddingHorizontal: 0 }]}>{footer}</View>}</ScrollView>
    {!inlineFooter && footer && <View style={s.footer}>{footer}</View>}
  </KeyboardAvoidingView></SafeAreaView>;
}
const s = StyleSheet.create({
  screen: { flex: 1, width: '100%', maxWidth: 430, alignSelf: 'center', overflow: 'hidden' }, nav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 }, navButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, content: { flexGrow: 1, gap: 18, paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24 }, footer: { paddingHorizontal: 24, paddingTop: 17, paddingBottom: 20, gap: 10, backgroundColor: t.color.background },
  knot: { position: 'absolute', top: -18, left: '50%', marginLeft: -26, width: 52, height: 34 }, pouch: { paddingTop: 27, paddingHorizontal: 23, paddingBottom: 22, gap: 0 }, card: { backgroundColor: '#fff', borderWidth: 1, borderColor: t.color.line, borderRadius: 18, paddingHorizontal:20, paddingVertical:23, gap: 10, boxShadow: '0 4px 0 #f1e9de' }, input: { borderWidth: 1.5, borderColor: t.color.input, borderRadius: 12, minHeight: 56, padding: 14, fontSize: 16, fontFamily: t.font.ja, color: t.color.ink, backgroundColor: '#fff' }, button: { minHeight: 56, paddingHorizontal: 18, paddingVertical: 14, borderTopLeftRadius: 10, borderTopRightRadius: 18, borderBottomRightRadius: 10, borderBottomLeftRadius: 18, boxShadow: '0 4px 0 #c91e2820', backgroundColor: t.color.action, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 12 }, secondary: { borderRadius:12, boxShadow:'none', minHeight: 48, paddingVertical: 10, borderWidth: 1.5, borderColor: t.color.indigo, backgroundColor: t.color.indigoSoft }, step: { paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: 'transparent', borderRadius: 6 },
});
