import type { PropsWithChildren, ReactNode } from 'react';
import { createContext, useContext } from 'react';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from '../components/feedback-pressable';
import { Button, ErrorLine, Heading, Hero, Icon, Note, Screen, Text, TextButton } from '../components/journey-ui';
import { firstSteps, type OwnerStatus } from '../lib/status';
import { useTextLayout } from '../lib/text-layout';
import { theme as t } from '../theme';

// 下は2タブ。既存の画面キーを保ち、振り返るの中に本棚・地図・いまのきみを置く。
export type TabKey = 'home' | 'books' | 'map' | 'remori' | 'me';
const TABS: { key: TabKey; label: string }[] = [{ key: 'home', label: 'ホーム' }, { key: 'books', label: '振り返る' }];
const SECTIONS: { key: TabKey; label: string }[] = [{ key: 'remori', label: 'いまのきみ' }, { key: 'books', label: '本棚' }, { key: 'map', label: '地図' }];
const InTabShell = createContext(false);
export const useInTabShell = () => useContext(InTabShell);

export function TabShell({ tab, select, backFromMe, children }: PropsWithChildren<{ tab: TabKey; select: (tab: TabKey) => void; backFromMe?: () => void }>) {
  const insets = useSafeAreaInsets();
  const { largeText } = useTextLayout();
  const { bookId } = useLocalSearchParams<{bookId?:string}>();
  const reading = largeText && tab === 'books' && !!bookId;
  const reflection = tab === 'books' || tab === 'map' || tab === 'remori';
  return <InTabShell.Provider value={true}><View style={{ flex: 1, backgroundColor: t.color.background }}>
    {reading ? <View style={{height:insets.top}}/> : <SafeAreaView edges={['top', 'left', 'right']} style={s.header}>
      <View style={s.headerRow}>
        <View style={{ width: 44 }}>{tab === 'me' && <Pressable accessibilityRole="button" accessibilityLabel="戻る" onPress={backFromMe ?? (() => select('home'))} style={s.headerButton}><Icon name="back" /></Pressable>}</View>
        <View style={s.logo}><Image source={require('../../assets/remori/ornaments/red-knot.svg')} style={{ width: 23, height: 20 }} /><Text style={{ fontSize: 18, letterSpacing: 4, color: t.color.ink }}>REMORI</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="じぶん（設定・アカウント）" accessibilityState={{ selected: tab === 'me' }} onPress={() => select('me')} style={[s.headerButton, tab === 'me' && s.iconActive]}><TabIcon tab="me" /></Pressable>
      </View>
      {reflection && <View testID="reflection-sections" accessibilityRole="tablist" accessibilityLabel="振り返るの表示" style={[s.sections, largeText && { flexWrap: 'wrap' }]}>{SECTIONS.map(item => <Pressable key={item.key} sound="select" accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{ selected: tab === item.key }} onPress={() => select(item.key)} style={[s.section, largeText && { flexBasis: '45%' }, tab === item.key && s.sectionActive]}><Text style={{ textAlign: 'center', fontSize: 14, lineHeight: 23, color: tab === item.key ? t.color.action : t.color.muted }}>{item.label}</Text></Pressable>)}</View>}
    </SafeAreaView>}
    <View style={{ flex: 1 }}>{children}</View>
    {!reading && <View testID="primary-tabs" accessibilityRole="tablist" accessibilityLabel="メインの画面" style={[s.bar, { paddingBottom: Math.max(insets.bottom, 8), paddingLeft: insets.left, paddingRight: insets.right }]}>
      {TABS.map((item) => {
        const active = item.key === 'books' ? reflection : tab === 'home';
        return <Pressable key={item.key} sound="select" accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{ selected: active }} onPress={() => select(item.key === 'books' ? 'remori' : item.key)} style={s.tab}>
          <View style={[s.iconBox, active && s.iconActive]}><TabIcon tab={item.key} /></View>
          <Text style={{ maxWidth: '100%', textAlign: 'center', fontSize: 12, lineHeight: 16, color: active ? t.color.action : t.color.muted }}>{item.label}</Text>
          <View style={{ height: 3, width: 30, borderRadius: 2, marginTop: 4, backgroundColor: active ? t.color.action : 'transparent' }} />
        </Pressable>;
      })}
    </View>}
    {reading && <View style={{height:insets.bottom}}/>}
  </View></InTabShell.Provider>;
}
function TabIcon({ tab }: { tab: TabKey }) {
  if (tab === 'home') return <Text style={{ fontSize: 25, lineHeight: 28 }}>⌂</Text>;
  if (tab === 'books') return <Icon name="book" />;
  if (tab === 'map') return <Icon name="pin" />;
  if (tab === 'remori') return <Image source={require('../../assets/remori/normal.webp')} contentFit="contain" style={{ width: 28, height: 28 }} />;
  return <View style={{ alignItems: 'center' }}><View style={{ width: 9, height: 9, borderRadius: 5, borderWidth: 1.6, borderColor: t.color.ink }} /><View style={{ width: 16, height: 8, marginTop: 1.5, borderTopLeftRadius: 8, borderTopRightRadius: 8, borderWidth: 1.6, borderBottomWidth: 0, borderColor: t.color.ink }} /></View>;
}

// タブの中の1ページ（上にロゴ、白い背景）
export function TabPage({ title, children, quiet = false }: PropsWithChildren<{ title: string; quiet?: boolean }>) {
  const inShell = useInTabShell();
  return <SafeAreaView edges={inShell ? ['left', 'right'] : ['top', 'left', 'right']} style={{ flex: 1, backgroundColor: t.color.background }}>

    <ScrollView style={{ flex: 1, width: '100%', maxWidth: 430, alignSelf: 'center' }} contentContainerStyle={s.page}>
      {!inShell && <View style={s.logo}><Image source={require('../../assets/remori/ornaments/red-knot.svg')} style={{ width: 23, height: 20 }} /><Text style={{ fontFamily: t.font.latin, fontSize: 19, letterSpacing: 3 }}>REMORI</Text></View>}
      <Text accessibilityRole="header" style={s.title}>{title}</Text>
      {children}
    </ScrollView>
  </SafeAreaView>;
}

// REMORIのタブ（ぼくの底にタッチする前）
export function RemoriLocked({ hasRemori, status, scan, error }: { hasRemori: boolean; status?: OwnerStatus | null; scan: () => void; error?: string | null }) {
  const { height, largeText } = useTextLayout();
  const compact = height < 740 && !largeText;
  // 目次の数だけを使う。振り返りの本文は読み取り後のHomeだけで扱う。
  const bound = status?.books.flatMap(book => book.pages).filter(page => page.status === 'served').length;
  const completed = status?.books.some(book => book.pages.length === 6 && book.pages.every(page => page.status === 'served'));
  return <TabPage title={hasRemori ? '思い出から見える、じぶんの変化' : 'ぼくを、きみのものに'}>
    <Hero mood="normal" gesture="bow" size={compact ? 'tiny' : 'small'} />
    {status?.hasInsight && <Text style={{ textAlign: 'center', color: t.color.action }}>「いまのきみ」が、できているよ。</Text>}
    {completed && <Text accessibilityLiveRegion="polite" style={{ textAlign: 'center', color: t.color.action }}>6つの思い出が、1冊になったね。ぼくにさわって、振り返ろう。</Text>}
    <View style={tabStyles.card}>
      <Text style={{ lineHeight: 26, color: t.color.muted }}>思い出で話したことから、大切にしていることや変化を見つけるよ。</Text>
      {bound !== undefined && <View style={{ padding: 14, borderRadius: 12, backgroundColor: t.color.warm, gap: 4 }}>
        <Text style={{ color: t.color.action, fontSize: 20, lineHeight: 30 }}>結んだ思い出　{bound}つ</Text>
        <Text style={{ fontSize: 14, lineHeight: 23, color: t.color.muted }}>{bound === 0 ? '思い出をREMORIに結ぶと、振り返る材料が増えていくよ。' : '思い出が増えるほど、前のじぶんとの違いが見えてくるよ。'}</Text>
      </View>}
    </View>
    <View style={{ gap: 10 }}>
      <ErrorLine>{error}</ErrorLine>
      <Button onPress={scan}>REMORIの底を読み取る</Button>
      <Note>REMORIの底（キノコのフタ）に、スマホをかざしてね。</Note>
    </View>
  </TabPage>;
}

// はじめにやること（REMORIをまだつないでいないとき）
export function FirstSteps({ status, email, scan, account, error }: { status: OwnerStatus; email: string; scan: () => void; account: () => void; error?: string | null }) {
  return <Screen title="REMORI" subtitle="はじめにやること" showBook={false} footer={<><Button onPress={scan}>REMORIの底を読み取る</Button><Note>REMORIの底（キノコのフタ）にスマホをかざしてね。つながったら、アプリから思い出を登録しよう。</Note></>}>
    <Heading centered>はじめに、{'\n'}ぼくをつなごう。</Heading>
    <FirstStepsList status={status} scan={scan} />
    <ErrorLine>{error}</ErrorLine>
    <Hero mood="happy" size="tiny" />
    <TextButton onPress={account}>{email} でログイン中（アカウント）</TextButton>
  </Screen>;
}
export function FirstStepsList({ status, compact = false, scan, register }: { status: OwnerStatus; compact?: boolean; scan?: () => void; register?: () => void }) {
  const { fontScale, largeText } = useTextLayout();
  const steps = firstSteps(status);
  const left = steps.filter((step) => !step.done).length;
  const markSize = Math.max(24, Math.ceil(18 * fontScale) + 6);
  return <View testID="first-steps" style={s.steps}>
    {compact && <Text style={{ color: t.color.action }}>はじめにやること（のこり{left}つ）</Text>}
    {steps.map((step, index) => {
      const action = step.key === 'trip' ? (status.hasRemori ? register : undefined) : scan;
      const mark = <View style={[s.mark, { width: markSize, height: markSize, borderRadius: markSize / 2 }, step.done && s.markDone]}><Text style={{ fontSize: 13, lineHeight: 18, color: step.done ? t.color.background : t.color.action }}>{step.done ? '✓' : index + 1}</Text></View>;
      const arrow = !step.done && action ? <View aria-hidden><Icon name="arrow" /></View> : null;
      const copy = <View style={{ flex: largeText ? undefined : 1 }}><Text style={[{ lineHeight: 24 }, step.done && { color: t.color.muted, textDecorationLine: 'line-through' }]}>{step.title}</Text>{!step.done && !compact && !largeText && <Text style={{ fontSize: 13, lineHeight: 21, color: t.color.muted }}>{step.detail}</Text>}</View>;
      const content = largeText ? <><View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>{mark}{arrow}</View>{copy}</> : <>{mark}{copy}{arrow}</>;
      const layout = largeText ? { flexDirection: 'column' as const, alignItems: 'stretch' as const } : undefined;
      return <View key={step.key} style={{ gap: 8 }}>{!step.done && action
        ? <Pressable accessibilityRole="button" accessibilityLabel={step.title} accessibilityHint={step.detail} onPress={action} style={[s.step, s.stepAction, layout]}>{content}</Pressable>
        : <View accessible accessibilityLabel={`${index + 1}. ${step.title}${step.done ? '、できた' : ''}`} style={[s.step, layout]}>{content}</View>}
        {!step.done && !compact && largeText && <Text style={{ fontSize: 13, lineHeight: 21, color: t.color.muted }}>{step.detail}</Text>}
      </View>;
    })}
  </View>;
}

export function Row({ label, value, action }: { label: string; value: string; action?: ReactNode }) {
  const { largeText } = useTextLayout();
  return <View style={[s.row, largeText && { flexDirection: 'column', alignItems: 'stretch' }]}><Text style={{ color: t.color.muted, fontSize: 13, width: largeText ? undefined : 72 }}>{label}</Text><Text style={{ flex: largeText ? undefined : 1, lineHeight: 24 }}>{value}</Text>{action}</View>;
}
export const tabStyles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: t.color.line, borderRadius: 18, padding: 16, backgroundColor: t.color.background, gap: 10 },
  link: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, borderWidth: 1, borderColor: t.color.line, borderRadius: 14, backgroundColor: t.color.surface },
});
const s = StyleSheet.create({
  header: { backgroundColor: t.color.background },
  headerRow: { width: '100%', maxWidth: 430, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 5 },
  headerButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  sections: { flexDirection: 'row', gap: 4, marginHorizontal: 20, marginBottom: 10, padding: 4, borderBottomWidth: 1, borderColor: t.color.line, maxWidth: 390, alignSelf: 'center', width: '90%' },
  section: { flex: 1, minHeight: 44, paddingHorizontal: 7, paddingVertical: 10, justifyContent: 'center', borderRadius: 14 },
  sectionActive: { borderBottomWidth: 1, borderBottomColor: t.color.action },
  bar: { flexDirection: 'row', borderTopWidth: 1, borderColor: t.color.line, backgroundColor: t.color.background, paddingTop: 6 },
  tab: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 2 },
  iconBox: { width: 44, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  iconActive: { backgroundColor: t.color.soft },
  page: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 28, gap: 14 },
  logo: { minHeight: 26, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 9 },
  title: { fontSize: 22, lineHeight: 32, textAlign: 'center' },
  steps: { borderWidth: 1, borderColor: t.color.line, borderRadius: 16, padding: 14, gap: 10, backgroundColor: t.color.surface },
  step: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  stepAction: { minHeight: 48, padding: 10, borderWidth: 1, borderColor: t.color.input, borderRadius: 12, backgroundColor: t.color.background },
  mark: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: t.color.action, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  markDone: { backgroundColor: t.color.action },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderColor: t.color.line, paddingVertical: 6 },
});
