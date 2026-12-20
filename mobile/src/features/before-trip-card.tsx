import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Pressable } from '../components/feedback-pressable';
import { Entrance } from '../components/motion';
import { Text } from '../components/ui';
import { BEFORE_QUESTIONS, beforeComplete, beforeLabel, type BeforeAnswers } from '../lib/before-trip';
import type { BeforeView } from '../lib/talk';
import { theme as t } from '../theme';

// 旅の前のきみ：旅を結ぶ前（0回目）に、4つから選ぶ。旅を結んだら、この答えと旅のきみをくらべる（いまのきみ・きみの糸）
// 10/23 社長「旅に行っていない1回目の時に話すとどうなるのか…決めたり」
export function BeforeTripCard({ before, save }: { before: BeforeView | null; save?: (answers: BeforeAnswers) => Promise<boolean> }) {
  const [answers, setAnswers] = useState<Partial<BeforeAnswers>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (before) return <View testID="before-done" style={s.card}>
    <Text style={s.eyebrow}>はじめる前のきみ</Text>
    {BEFORE_QUESTIONS.map((q) => <View key={q.key} style={s.row}><Text style={s.key}>{q.short}</Text><Text style={{ flex: 1, lineHeight: 24 }}>{beforeLabel(q.key, before[q.key])}</Text></View>)}
    <Text style={s.muted}>思い出を1つ結ぶと、この答えと、思い出で見えたきみをくらべるよ。</Text>
  </View>;
  const ready = beforeComplete(answers);
  async function submit() {
    if (!ready || busy || !save) return;
    setBusy(true); setError(null);
    try { await save(answers as BeforeAnswers); } catch (failure) { setError(failure instanceof Error ? failure.message : 'うまく届かなかったみたい。もう一度、押してみてね。'); } finally { setBusy(false); }
  }
  return <Entrance><View testID="before-form" style={s.card}>
    <Text style={s.eyebrow}>はじめる前のきみ</Text>
    <Text style={{ lineHeight: 26 }}>思い出を結ぶ前に、4つだけ教えて。思い出を結んだら、この答えと、思い出で見えたきみをくらべるよ。</Text>
    {BEFORE_QUESTIONS.map((q) => <View key={q.key} style={{ gap: 6 }}>
      <Text style={{ fontSize: 15, lineHeight: 24 }}>{q.question}</Text>
      <View style={s.chips}>{q.options.map((o) => {
        const selected = answers[q.key] === o.value;
        return <Pressable key={o.value} sound="select" accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: busy }} disabled={busy} onPress={() => setAnswers((a) => ({ ...a, [q.key]: o.value }))} style={[s.chip, selected && s.chipOn]}><Text style={{ fontSize: 14, lineHeight: 20, color: selected ? '#fff' : t.color.ink }}>{o.label}</Text></Pressable>;
      })}</View>
    </View>)}
    <Pressable sound="select" primary tone="red" accessibilityRole="button" accessibilityLabel="これで教える" accessibilityState={{ disabled: !ready || busy || !save }} disabled={!ready || busy || !save} onPress={() => void submit()} style={[s.submit, (!ready || busy) && { backgroundColor: t.color.disabled }]}><Text style={{ color: ready && !busy ? '#fff' : t.color.muted, textAlign: 'center' }}>{busy ? '届けているよ…' : 'これで教える'}</Text></Pressable>
    {!!error && <Text accessibilityRole="alert" style={{ color: t.color.action }}>{error}</Text>}
  </View></Entrance>;
}
const s = StyleSheet.create({
  card: { borderWidth: 1.5, borderColor: t.color.gold, borderRadius: 18, padding: 18, backgroundColor: '#fffdf7', gap: 12 },
  eyebrow: { fontSize: 12, lineHeight: 20, color: t.color.muted, textAlign: 'center', letterSpacing: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 20, borderWidth: 1.5, borderColor: t.color.input, backgroundColor: '#fff' },
  chipOn: { backgroundColor: t.color.action, borderColor: t.color.action },
  submit: { minHeight: 48, justifyContent: 'center', borderRadius: 24, backgroundColor: t.color.action },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center', borderBottomWidth: 1, borderColor: '#eee5d9', paddingVertical: 6 },
  key: { width: 96, fontSize: 13, color: t.color.muted },
  muted: { color: t.color.muted, lineHeight: 22, fontSize: 13 },
});
