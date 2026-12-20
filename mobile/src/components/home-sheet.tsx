import { Pressable } from './feedback-pressable';
import { useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { Modal, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { BookTransition } from './book-transition';
import { feedback } from '../lib/feedback';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './ui';
import { theme as t } from '../theme';
import { useTextLayout } from '../lib/text-layout';

// ホームを残したまま開く詳細。端末の戻るも同じ閉じる操作へ戻す。
export function HomeSheet({ title, close, children, hint, book = false, dense = false, reduced }: PropsWithChildren<{ title: string; close: () => void; hint?: string; book?: boolean; dense?: boolean; reduced: boolean }>) {
  const { largeText } = useTextLayout();
  const { height } = useWindowDimensions(), insets = useSafeAreaInsets();
  const progress = useSharedValue(0), retreat = useSharedValue(0), locked = useRef(false);
  const [arrived, setArrived] = useState(reduced);
  const [closing, setClosing] = useState(false);
  useEffect(() => { if (reduced && locked.current) close(); }, [close, reduced]);
  useEffect(() => {
    progress.set(withTiming(1, { duration: reduced ? 0 : book ? 720 : 280, easing: Easing.linear }, done => { if (done) scheduleOnRN(setArrived, true); }));
    return () => { cancelAnimation(progress); cancelAnimation(retreat); };
  }, [book, progress, reduced, retreat]);
  function dismiss() {
    if (locked.current) return;
    locked.current = true; setClosing(true); feedback('tap');
    retreat.set(withTiming(1, { duration: reduced ? 0 : book ? 560 : 220, easing: Easing.linear }, done => { if (done) scheduleOnRN(close); }));
  }
  const sheetHeight = Math.min(height - insets.top - 70, height * .83);
  const shade = useAnimatedStyle(() => ({ opacity: .26 * progress.value * (1 - retreat.value) }));
  const movement = useAnimatedStyle(() => ({
    opacity: reduced ? 1 : book ? closing ? interpolate(retreat.value, [0, 180 / 560, 1], [1, 0, 0]) : interpolate(progress.value, [0, 520 / 720, 1], [0, 0, 1]) : 1,
    transform: [{ translateY: reduced ? 0 : book ? (1 - progress.value) * 24 + retreat.value * 24 : (1 - progress.value + retreat.value) * sheetHeight }],
  }));
  return <Modal transparent visible animationType="none" onRequestClose={dismiss} statusBarTranslucent>
    <View style={[s.overlay,{marginTop:insets.top}]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#332d2b' }, shade]} />
      <Pressable accessibilityRole="button" accessibilityLabel="ホームに戻る" onPress={dismiss} style={StyleSheet.absoluteFill} />
      <Animated.View testID="home-sheet" accessibilityViewIsModal onAccessibilityEscape={dismiss} style={[s.sheet, { height: sheetHeight, paddingBottom: Math.max(16, insets.bottom) }, movement]}>
        <View style={s.handle} />
        <View style={s.header}><Text accessibilityRole="header" style={s.title}>{title}</Text><Pressable accessibilityRole="button" accessibilityLabel="閉じる" onPress={dismiss} style={s.close}><Text style={{fontSize:26,lineHeight:30}}>×</Text></Pressable></View>
        <ScrollView testID="home-sheet-scroll" contentContainerStyle={[s.content,dense&&{gap:14,paddingVertical:18}]} showsVerticalScrollIndicator keyboardShouldPersistTaps="handled">{arrived && children}{largeText && hint && <Text style={s.hint}>{hint}</Text>}</ScrollView>
        {!largeText && hint && <Text style={s.hint}>{hint}</Text>}
      </Animated.View>
      {book && !reduced && <BookTransition phase={closing ? retreat : progress} closing={closing} />}
    </View>
  </Modal>;
}
const s = StyleSheet.create({ overlay:{flex:1,justifyContent:'flex-end',alignItems:'center'},sheet:{width:'100%',maxWidth:430,backgroundColor:t.color.background,borderTopLeftRadius:28,borderTopRightRadius:28,overflow:'hidden'},handle:{width:38,height:4,borderRadius:3,backgroundColor:'#d9d1c7',alignSelf:'center',marginTop:10},header:{marginHorizontal:20,paddingTop:10,paddingBottom:12,borderBottomWidth:1,borderColor:t.color.line,flexDirection:'row',alignItems:'center',gap:8},title:{fontSize:20,flex:1},close:{width:44,height:44,borderWidth:1,borderColor:t.color.line,borderRadius:22,alignItems:'center',justifyContent:'center'},content:{padding:24,paddingHorizontal:20,gap:20},hint:{paddingVertical:8,paddingHorizontal:20,textAlign:'center',backgroundColor:'#faf6f0',borderTopWidth:1,borderColor:t.color.line,color:t.color.muted} });
