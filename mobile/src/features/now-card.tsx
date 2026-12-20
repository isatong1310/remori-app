import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Pressable } from '../components/feedback-pressable';
import { Entrance } from '../components/motion';
import { Text } from '../components/ui';
import { REACTION_LABELS } from '../lib/chat';
import type { CarryChoice } from '../lib/change-confirmation';
import { insightPresentation, type ChangeReaction, type InsightView, type PastInsightView, type FeedbackReason, type Leaning } from '../lib/talk';
import { theme as t } from '../theme';
import { useTextLayout } from '../lib/text-layout';
import { RemoriActor } from '../components/remori-actor';
import { Button, Field } from '../components/journey-ui';

const FEEDBACK_LABELS = {scene:'場面の受け取り方',meaning:'見つけたこと',change:'前とのちがい',wording:'言い方'} as const;

// 「いまのきみ」：旅の根拠から見つけた仮説、本人の答え、次の旅の問いを1つの流れで渡す。
// 10/23 社長「会話すらもめんどくさくなってしまう人もいる…例え話をした後に、その人に分かりやすく伝えてる…そういうところだけをうまく切り取ってほしい」
export function NowCard({ insight, past, boundCount, failed = false, answer, carry, retry }: { insight: InsightView | null | undefined; past: PastInsightView[]; boundCount: number; failed?: boolean; retry?: () => Promise<boolean>; answer?: (id: string, reaction: ChangeReaction, words?: string, reason?: FeedbackReason) => Promise<boolean>; carry?: (id: string, choice: CarryChoice, initialLeaning?: Leaning) => Promise<boolean> }) {
  const { largeText } = useTextLayout();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ChangeReaction | null>(null);
  const [words, setWords] = useState('');
  const [reason, setReason] = useState<FeedbackReason | undefined>();
  const [initialLeaning, setInitialLeaning] = useState<Leaning>('unclear');
  const [addingAnswer, setAddingAnswer] = useState(false);
  const [showPast,setShowPast]=useState(false);
  const complete = !!insight && insight.reaction !== null && insight.carried !== null;
  // 回答中は閉じない。次に開いたときだけ、済んだ内容を短い表紙にする。
  const [expanded, setExpanded] = useState(!complete);
  const [acknowledged, setAcknowledged] = useState(0);
  const acting = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!acknowledged) return;
    const timer = setTimeout(() => setAcknowledged(0), 1200);
    return () => clearTimeout(timer);
  }, [acknowledged]);
  const open = !complete || expanded;
  async function act(run: () => Promise<boolean>) {
    if (acting.current) return;
    acting.current = true; setBusy(true); setError(null);
    try { if (await run() && alive.current) setAcknowledged(value => value + 1); }
    catch (failure) { if (alive.current) setError(failure instanceof Error ? failure.message : 'うまく届かなかったみたい。もう一度、押してみてね。'); }
    finally { acting.current = false; if (alive.current) setBusy(false); }
  }
  const retryButton = retry && <Button secondary disabled={busy} onPress={()=>void act(retry)}>もう一度、確かめる</Button>;
  const correction = insight?.reaction && insight.reaction !== "yes" ? insight.ownWords?.trim() : "";
  const question = insight?.sides && ["both","neither"].includes(initialLeaning) ? `${insight.sides[0]}と${insight.sides[1]}に共通しているのは何だろう？` : insight?.question;
  if (!insight) return <View testID="now-empty" style={s.card}>
    <Text style={s.eyebrow}>いまのきみ</Text>
    {/* 作れなかったときは、いつまでも「まとめているよ」にしない（10/24 Claude・最終確認で社長が言葉を決める） */}
    <Text style={s.body}>{boundCount === 0 ? '思い出を1つ結ぶと、ここに「いまのきみ」が出るよ。思い出から見つけたことを伝えるね。' : failed ? 'この思い出のまとめは、うまく作れなかったよ。次の思い出を結んだら、この思い出もいっしょにまとめて見るね。' : 'いま、きみの思い出をまとめているよ。少ししてから、もう一度ひらいてね。'}</Text>
    {failed && retryButton}
    {!!error && <Text accessibilityRole="alert">{error}</Text>}
  </View>;
  const presentation = insightPresentation(insight);
  return <View style={{ gap: 12 }}>
    {/* 前の旅の「いまのきみ」は出したまま、いちばん新しい旅のまとめを作れなかったことも知らせる（Codex 1024_01） */}
    {failed && <View style={{gap:8}}><Text testID="now-latest-failed" style={[s.muted, { textAlign: 'center' }]}>いちばん新しい思い出のまとめは、うまく作れなかったよ。前の思い出までの「いまのきみ」だよ。</Text>{retryButton}</View>}
    <Entrance><View testID="now-card" style={s.card}>
      {complete ? <Pressable testID="now-toggle" accessibilityRole="button" accessibilityLabel="いまのきみ" accessibilityState={{ expanded: open }} onPress={() => setExpanded(value => !value)} style={s.cover}>
        <View style={s.coverHeading}><Text style={s.eyebrow}>いまのきみ</Text><Text aria-hidden style={s.label}>{open ? '⌃' : '⌄'}</Text></View>
        <Text accessibilityRole="header" style={s.metaphor}>{presentation.heading}</Text>
      </Pressable> : <><Text style={s.eyebrow}>いまのきみ</Text><Text accessibilityRole="header" style={s.metaphor}>{presentation.heading}</Text></>}
      {!!presentation.metaphor && <Text style={s.body}>{presentation.metaphor}</Text>}
      {!!insight.metaphor && (insight.reaction === null || insight.reaction === 'yes') && <Text style={s.label}>つまり</Text>}
      {!!presentation.body && <Text style={s.body}>{presentation.body}</Text>}
      {open && <>
      {!!insight.evidence?.length && <View testID="now-evidence" style={{gap:4}}>{insight.evidence.map((e,i)=><Text key={`${e.eventId}:${i}`} style={s.from}>{e.title}：{e.scene}</Text>)}</View>}
      {insight.trips.length > 0 && <Text style={s.from}>{insight.trips.map((trip) => `「${trip}」`).join('・')}から</Text>}</>}
      {!!insight.change && insight.reaction !== 'partly' && insight.reaction !== 'no' && <View testID="now-change" style={s.change}><Text style={s.label}>前とくらべて</Text><Text style={s.body}>{insight.change}</Text></View>}
      {insight.reaction === null ? editing ? <View testID="now-feedback" style={{gap:10}}>
        <Text style={s.label}>どこが違ったかな</Text>
        {!!error && <Text accessibilityRole="alert" style={{color:t.color.action}}>{error}</Text>}
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{([['scene','場面の受け取り方'],['meaning','見つけたこと'],['change','前とのちがい'],['wording','言い方']] as const).map(([key,label])=><Pressable key={key} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected:reason===key,disabled:busy}} disabled={busy} onPress={()=>setReason(reason===key?undefined:key)} style={[s.choice,{flex:undefined,padding:10,borderColor:reason===key?t.color.action:t.color.input}]}><Text style={{fontSize:14}}>{label}</Text></Pressable>)}</View>
        <Field label="一言でも、書かなくてもいいよ" value={words} onChangeText={setWords} multiline maxLength={300} editable={!busy}/>
        <Button disabled={busy || !answer} onPress={()=>answer && void act(async()=>{const ok=await answer(insight.id,editing,words.trim(),reason);if(ok)setEditing(null);return ok;})}>この答えを伝える</Button>
        <Button secondary disabled={busy} onPress={()=>setEditing(null)}>戻る</Button>
      </View> : <View style={{ gap: 8 }}>
        <Text style={s.muted}>きみは、どう思う？ 答えは、次の「いまのきみ」に生かすよ。</Text>
        <View style={[s.choices, largeText && { flexDirection: 'column' }]}>{(['yes', 'partly', 'no'] as const).map((reaction) => <Pressable sound="select" key={reaction} accessibilityRole="button" accessibilityLabel={REACTION_LABELS[reaction]} accessibilityState={{ disabled: busy || !answer }} disabled={busy || !answer} onPress={() => reaction==='yes' ? answer && void act(() => answer(insight.id, reaction)) : setEditing(reaction)} style={[s.choice, largeText && { flex: undefined, paddingVertical: 10 }, busy && { opacity: .5 }]}><Text style={{ fontSize: 14, lineHeight: 22, textAlign: 'center' }}>{REACTION_LABELS[reaction]}</Text></Pressable>)}</View>
      </View> : <View style={{ minHeight: 48, justifyContent: 'center', paddingRight: 56 }}>
        <Text style={s.muted}>きみの答え：{REACTION_LABELS[insight.reaction]}{insight.reaction === 'no' ? '。次は、別の見方をするね。' : ''}</Text>
        {!!insight.reason && <Text style={s.muted}>確かめ直すところ：{FEEDBACK_LABELS[insight.reason]}</Text>}
        {!!insight.ownWords && !correction && <Text style={s.muted}>{insight.ownWords}</Text>}
        {!!acknowledged && <View testID="now-acknowledged" style={{ position: 'absolute', right: 0, top: 0 }}><RemoriActor pose="nod" width={52} height={48} trigger={acknowledged} priority={20} decorative /></View>}
      </View>}
      {open && <><View style={s.divider} />
      <Text style={s.label}>次の思い出で、考えてみる問い</Text>
      <Text style={s.question}>{question?.trim() || "この思い出からの問いは、まだ作れなかったよ。"}</Text>
      {!insight.question.trim() && retryButton}
      {insight.question.trim() && (insight.carried === null ? <View style={{ gap: 4 }}>
        {!!insight.sides && <><Pressable accessibilityRole="button" accessibilityState={{expanded:addingAnswer}} onPress={()=>setAddingAnswer(v=>!v)} style={s.skip}><Text style={s.label}>今の答えも添える</Text></Pressable>{addingAnswer&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{(['a','b','both','neither','unclear'] as const).map((value)=><Pressable key={value} accessibilityRole="button" accessibilityState={{selected:initialLeaning===value,disabled:busy}} disabled={busy} onPress={()=>setInitialLeaning(value)} style={[s.choice,{flex:undefined,padding:10,borderColor:initialLeaning===value?t.color.action:t.color.input}]}><Text style={{fontSize:14}}>{value==='a'?insight.sides![0]:value==='b'?insight.sides![1]:value==='both'?'どっちも':value==='neither'?'どちらでもない':'まだわからない'}</Text></Pressable>)}</View>}</>}
        <Pressable sound="select" accessibilityRole="button" accessibilityLabel="この問いを持っていく" accessibilityState={{ disabled: busy || !carry }} disabled={busy || !carry} onPress={() => carry && void act(() => carry(insight.id, 'keep', initialLeaning))} style={[s.keep, busy && { opacity: .5 }]}><Text style={{ color: '#fff', textAlign: 'center' }}>この問いを持っていく</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="今回はいい" disabled={busy || !carry} onPress={() => carry && void act(() => carry(insight.id, 'skip'))} style={s.skip}><Text style={[s.muted, { textDecorationLine: 'underline' }]}>今回はいい</Text></Pressable>
      </View> : <Text style={s.muted}>{insight.carried === 'keep' ? '次の思い出を話すとき、この問いをまた聞くね。' : '今回は、持っていかないよ。'}</Text>)}</>}
      {!!error && !editing && <Text accessibilityRole="alert" style={{ color: t.color.action }}>{error}</Text>}
    </View></Entrance>
    {past.length > 0 && <View testID="now-history" style={s.history}>
      <Pressable accessibilityRole="button" accessibilityState={{expanded:showPast}} onPress={()=>setShowPast(value=>!value)} style={{minHeight:44,justifyContent:'center'}}><Text style={s.label}>これまでのきみ　{showPast?'⌃':'⌄'}</Text></Pressable>
      {showPast && past.map((item) => { const shown = insightPresentation(item); return <View key={item.id} style={[s.pastRow, largeText && { flexDirection: 'column' }]}>
        <Text style={s.date}>{item.createdAt.slice(0, 10).replaceAll('-', '.')}</Text>
        <View style={{ flex: largeText ? undefined : 1, gap: 4 }}><Text style={{ lineHeight: 24 }}>{shown.heading}</Text>{!!shown.metaphor && <Text style={s.body}>{shown.metaphor}</Text>}{!!shown.body && <Text style={s.body}>{shown.body}</Text>}<Text style={[s.from, { marginTop: 0 }]}>{item.trips.map((trip) => `「${trip}」`).join('・')}から{item.reaction ? `・${REACTION_LABELS[item.reaction]}` : ''}</Text></View>
      </View>; })}
    </View>}
  </View>;
}
const s = StyleSheet.create({
  card: { borderWidth: 1.5, borderColor: t.color.gold, borderRadius: 18, padding: 18, backgroundColor: '#fffdf7', gap: 8 },
  cover: { minHeight: 44, gap: 4 },
  coverHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { fontSize: 12, lineHeight: 20, color: t.color.muted, textAlign: 'center', letterSpacing: 2 },
  metaphor: { fontSize: 21, lineHeight: 32, textAlign: 'center', marginVertical: 4 },
  label: { fontSize: 13, lineHeight: 20, color: t.color.action },
  body: { lineHeight: 26 },
  from: { fontSize: 12, lineHeight: 20, color: t.color.muted, marginTop: 2 },
  muted: { color: t.color.muted, lineHeight: 24 },
  choices: { flexDirection: 'row', gap: 8 },
  choice: { flex: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: 6, borderWidth: 1.5, borderColor: t.color.input, borderRadius: 12, backgroundColor: '#fff' },
  change: { gap: 2, padding: 12, borderRadius: 12, backgroundColor: t.color.soft },
  divider: { height: 1, borderTopWidth: 1, borderStyle: 'dashed', borderColor: t.color.line, marginVertical: 6 },
  question: { fontSize: 17, lineHeight: 28 },
  keep: { minHeight: 48, justifyContent: 'center', borderRadius: 24, backgroundColor: t.color.action, marginTop: 4 },
  skip: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  history: { borderWidth: 1, borderColor: t.color.line, borderRadius: 16, padding: 15, gap: 10, backgroundColor: '#fffefc' },
  pastRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  date: { fontSize: 12, lineHeight: 24, color: t.color.muted, fontFamily: t.font.latin },
});
