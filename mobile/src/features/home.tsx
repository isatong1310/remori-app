import { ScrollView, StyleSheet, View } from 'react-native';
import { useState } from 'react';
import { router } from 'expo-router';
import { Pressable } from '../components/feedback-pressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingGate } from '../components/loading';
import { Button, ErrorLine, Text } from '../components/journey-ui';
import { RemoriActor } from '../components/remori-actor';
import { ReflectionShelf } from '../components/reflection-shelf';
import { boundMemoryCount, homeTrips, volumeName, type HomeData } from '../lib/home';
import type { RenameBook } from '../lib/book-title';
import type { HomeVisits } from '../lib/home-alive';
import { availableDate, type Leaning } from '../lib/talk';
import type { CarryChoice } from '../lib/change-confirmation';
import type { BeforeAnswers } from '../lib/before-trip';
import { theme as t } from '../theme';
import { NowCard } from './now-card';
import { BeforeTripCard } from './before-trip-card';
import { AnswerComparisons } from './answer-comparisons';
import { ChangeCards, type AnswerChange } from './change-cards';
import { ThreadCard } from './thread-card';
import { useInTabShell } from './main-tabs';
import { HomeReflection } from './home-reflection';

// これまでの旅から見た本人の姿を先に、旅の記録を最後に置く。
export function Home({ data, loading = false, error, retry, lock, talk, answerChange, carry, saveBefore, retryInsight, open, renameBook }: { data: HomeData | null; renameBook?: RenameBook; userId?: string; visitKey?: number; visits?: HomeVisits; loading?: boolean; error?: string | null; retry: () => void; lock: () => void; scan?: () => void; account?: () => void; relink?: () => void; talk?: () => void; answerChange?: AnswerChange; carry?: (id: string, choice: CarryChoice, initialLeaning?: Leaning) => Promise<boolean>; retryInsight?: () => Promise<boolean>; saveBefore?: (answers: BeforeAnswers) => Promise<boolean>; preview?: boolean; open?: (id: string) => void }) {
  const inShell = useInTabShell();
  const [remembering, setRemembering] = useState(false);
  const [beforeOpen, setBeforeOpen] = useState(false);
  const boundCount = data ? boundMemoryCount(data.books) : 0;
  const status = data?.kizuki?.talk;
  const canTalk = status?.state === 'ready' || status?.state === 'active';
  return <LoadingGate loading={loading && !data} shape="home"><SafeAreaView edges={inShell ? ['left', 'right'] : ['top', 'left', 'right']} style={s.safe}>
    <ScrollView testID="home-fixed" style={s.scroll} contentContainerStyle={s.content}>
      <Text accessibilityRole="header" style={s.title}>いまのきみ</Text>
      <Text style={s.intro}>これまでの思い出をまとめて見た、きみのこと。</Text>
      <ErrorLine>{error}</ErrorLine>
      {error && data && <Button secondary onPress={retry}>もう一度、確かめる</Button>}
      {data && boundCount === 0 ? <>
        <View style={s.card}>
          <RemoriActor pose="normal" width={96} height={96} decorative/>
          <Text>最初の思い出を結んだら、ここでいっしょに振り返ろう。</Text>
          <Button onPress={() => router.replace('/?tab=home')}>最初の思い出へ</Button>
        </View>
        {data.kizuki?.baseline !== undefined && <View style={{ gap: 12 }}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: beforeOpen }} onPress={() => setBeforeOpen(value => !value)} style={[s.card, { minHeight: 48 }]}><Text>{data.kizuki.baseline ? 'はじめる前に、話したこと' : 'はじめる前の4つの問い（任意）'}　{beforeOpen ? '−' : '＋'}</Text></Pressable>
          {beforeOpen && <BeforeTripCard before={data.kizuki.baseline} save={saveBefore}/>}
        </View>}
      </> : data ? <>
        <View testID="reflection-talk-entry" style={s.card}>
          <View style={s.row}><RemoriActor pose="normal" width={72} height={72} decorative/><Text style={{ flex: 1, lineHeight: 26 }}>思い出を重ねて見えてきたことも、変わってきたことも。いっしょに話そう。</Text></View>
          <Button disabled={!canTalk || !talk} onPress={() => talk?.()}>ぼくと話す</Button>
          <Text style={s.intro}>これまでの思い出をまとめて</Text>
          {!canTalk && <Text style={s.hint}>{status?.state === 'waiting' ? `次に話せるのは${availableDate(status.availableAt)}。` : boundCount === 0 ? '最初の思い出を結んだら、そのときから話し始めよう。' : status ? '思い出を結んで少し日がたったら、ここで話せるよ。' : '話せるか、いまは確かめられなかったよ。'}</Text>}
        </View>
        <NowCard key={data.kizuki?.insight?.id} insight={data.kizuki?.insight} past={data.kizuki?.insights ?? []} boundCount={boundCount} failed={!!data.kizuki?.insightFailed} retry={retryInsight} answer={answerChange ? (id, reaction, words, reason) => answerChange(`insight:${id}`, reaction, words, reason) : undefined} carry={carry}/>
        {!!data.kizuki?.comparisons?.length && <AnswerComparisons items={data.kizuki.comparisons} answer={answerChange}/>}
        {data.kizuki?.changeItems ? <ChangeCards items={data.kizuki.changeItems} answer={answerChange}/> : !!data.kizuki?.changes.length && <View style={s.card}><Text style={s.heading}>変わってきたこと（かも）</Text>{data.kizuki.changes.map((text, index) => <Text key={index}>{text}</Text>)}</View>}
        {!!data.reflection?.tendencies.length && <View style={s.card}><Text style={s.heading}>くり返し見えてきたこと</Text>{data.reflection.tendencies.map((item, index) => <View key={index} style={{ gap: 4 }}><Text>{item.text}</Text><Text style={s.hint}>この思い出から：{item.trips.join('・')}</Text></View>)}</View>}
        {!!data.kizuki?.questions.find(q => q.state !== 'answered') && <View style={s.card}><Text style={s.heading}>次の思い出で、ぼくが聞きたいこと</Text><Text>{data.kizuki.questions.find(q => q.state !== 'answered')?.question}</Text><Text style={s.hint}>思い出の場面を聞きながら、一度だけ聞くね。どちらでもない、でもいいよ。</Text></View>}
        {data.bookSummary && <View testID="book-summary" style={s.card}><Text style={s.heading}>この本のころのきみ</Text><Text style={s.hint}>{volumeName(data.bookSummary.volume)}の、6つの思い出から。</Text><Text>{data.bookSummary.text ?? '6つの思い出が、1冊になったね。まとめは、まだ用意できていないよ。'}</Text>{!data.bookSummary.text && <Button secondary onPress={retry}>もう一度、確かめる</Button>}</View>}
        <View style={s.card}><Pressable accessibilityRole="button" accessibilityState={{ expanded: remembering }} onPress={() => setRemembering(value => !value)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={s.heading}>ぼくが覚えていること　{remembering ? '⌃' : '⌄'}</Text></Pressable>{remembering && <HomeReflection reflection={data.reflection} tripCount={homeTrips(data.books).length} kizuki={data.kizuki} answerChange={answerChange}/>}</View>
        {data.kizuki && <ThreadCard before={data.kizuki.baseline ?? null} trips={data.kizuki.thread ?? []} connections={data.kizuki.connections} photoOf={id => data.kizuki?.thread?.find(trip => trip.id === id)?.photo ?? data.books.flatMap(book => book.pages).find(page => page.memoryId === id)?.photo ?? null}/>}
        <ReflectionShelf books={data.books} open={open} rename={renameBook}/>
      </> : <View style={s.card}><Text>{error || 'きみの思い出を、いまは読み込めなかったよ。'}</Text><Button secondary onPress={retry}>もう一度、確かめる</Button><Button secondary onPress={lock}>ホームを閉じる</Button></View>}
    </ScrollView>
  </SafeAreaView></LoadingGate>;
}
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: t.color.background }, scroll: { flex: 1, width: '100%', maxWidth: 430, alignSelf: 'center' },
  content: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 28, gap: 16 }, title: { fontSize: 22, lineHeight: 32, textAlign: 'center' },
  intro: { fontSize: 13, lineHeight: 23, textAlign: 'center', color: t.color.muted }, row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  card: { borderWidth: 1, borderColor: t.color.line, borderRadius: 18, padding: 16, gap: 12, backgroundColor: t.color.surface },
  heading: { fontSize: 18, lineHeight: 27 }, hint: { fontSize: 13, lineHeight: 22, color: t.color.muted },
});
