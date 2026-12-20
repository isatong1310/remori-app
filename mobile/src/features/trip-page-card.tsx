import { StyleSheet, View } from 'react-native';
import { useState, type ReactNode } from 'react';
import { Entrance } from '../components/motion';
import { Text, TextButton } from '../components/journey-ui';
import { REACTION_LABELS } from '../lib/chat';
import { tripDiscovery } from '../lib/conversation-thread';
import type { Media, TripSummary } from '../lib/page';
import { theme as t } from '../theme';
import { ChatPhoto } from './conversation';
import type { MovieInsight } from '../lib/word-review';

function Knot({ number, title, color, last = false, pending = false, children }: { number: string; title: string; color: string; last?: boolean; pending?: boolean; children: ReactNode }) {
  return <View style={s.item}>
    <View style={s.rail} accessible={false}>{!last && <View style={[s.line, { borderColor: color, borderStyle: pending ? 'dashed' : 'solid' }]}/>}<View style={[s.knot, { borderColor: color }]}><Text style={{ fontSize: 12, lineHeight: 18, color }}>{number}</Text></View></View>
    <View style={s.body}><Text style={[s.no, { color }]}>{title}</Text>{children}</View>
  </View>;
}

// 3つの結び目は「選んだ→確かめた→残す」の順。気持ちの因果関係を図で作らない。
export function TripPageCard({ summary, media, pageLabel, insight }: { summary: TripSummary; media: Media[]; pageLabel: string; insight?: MovieInsight }) {
  const [photoWidth, setPhotoWidth] = useState(0);
  const [insightOpen, setInsightOpen] = useState(false);
  const peak = summary.peakMediaId ? media.find((m) => m.id === summary.peakMediaId) : undefined;
  const discovery = tripDiscovery(summary);
  if (!peak && !summary.peakWords && !discovery && !summary.keep) return null;
  return <Entrance><View testID="trip-page" style={s.page}>
    <Text style={s.eyebrow}>{pageLabel}　この思い出のページ</Text>
    <Text accessibilityRole="header" style={s.heading}>このとき、話したこと</Text>
    {(peak || !!summary.peakWords) && <Knot number="写" title="きみが選んだ場面" color={t.color.indigo} last={!discovery && !summary.keep}>
      {!!summary.peakWords && <Text style={s.words}>「{summary.peakWords}」</Text>}
      {peak && <View onLayout={event => setPhotoWidth(event.nativeEvent.layout.width)} style={{ alignSelf: 'stretch' }}>
        {photoWidth > 0 && <View style={[s.photo, { width: photoWidth, height: photoWidth * 3 / 4 }]}><ChatPhoto item={peak}/></View>}
      </View>}
    </Knot>}
    {discovery && <Knot number="答" title={discovery.title} color={t.color.wisteria} last={!summary.keep} pending={discovery.state === 'unconfirmed'}>
      <View testID={`trip-discovery-${discovery.state}`} style={[s.discovery, discovery.state === 'unconfirmed' && { borderStyle: 'dashed' }]}>
        <Text style={s.label}>{discovery.state === 'corrected' && summary.self?.words ? `「${discovery.text}」` : discovery.text}</Text>
        {summary.self?.reaction && <Text style={s.muted}>きみの答え：{REACTION_LABELS[summary.self.reaction]}</Text>}
        {discovery.state === 'unconfirmed' && <Text style={s.muted}>これは、ぼくが思ったこと。まだ、きみには確かめていないよ。</Text>}
        {discovery.state === 'confirmed' && insight && insight.label === summary.self?.label && <>
          <TextButton onPress={() => setInsightOpen(!insightOpen)}>{insightOpen ? '確かめた言葉を、閉じる' : '確かめた言葉を、全文読む'}</TextButton>
          {insightOpen && <Text style={s.words}>{insight.sentence}</Text>}
        </>}
      </View>
    </Knot>}
    {!!summary.keep && <Knot number="残" title="きみが残すと決めた言葉" color={t.color.amber} last>
      <Text style={s.words}>「{summary.keep}」</Text>
      <Text style={s.muted}>この言葉を、動画の結びに。</Text>
    </Knot>}
  </View></Entrance>;
}
const s = StyleSheet.create({
  page: { borderWidth: 1, borderColor: t.color.line, borderRadius: 18, padding: 16, backgroundColor: '#fffdf7', gap: 10 },
  eyebrow: { fontSize: 12, lineHeight: 20, color: t.color.muted, letterSpacing: 1 }, heading: { fontSize: 19, lineHeight: 29 },
  item: { flexDirection: 'row', gap: 10 }, rail: { width: 32, alignItems: 'center' },
  line: { position: 'absolute', top: 20, bottom: -12, borderLeftWidth: 2 }, knot: { minWidth: 28, minHeight: 28, padding: 3, borderRadius: 16, borderWidth: 1.5, backgroundColor: '#fffdf7', alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 8, paddingBottom: 10 }, no: { fontSize: 13, lineHeight: 22 },
  photo: { borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: '#fff' },
  words: { fontSize: 16, lineHeight: 27 }, label: { fontSize: 17, lineHeight: 28 },
  discovery: { padding: 12, borderWidth: 1, borderColor: t.color.wisteria, backgroundColor: t.color.wisteriaSoft, borderRadius: 12, gap: 8 },
  muted: { fontSize: 12, lineHeight: 21, color: t.color.muted },
});
