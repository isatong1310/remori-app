import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Text } from '../components/ui';
import { BEFORE_QUESTIONS, beforeLabel } from '../lib/before-trip';
import type { BeforeView, ThreadTrip } from '../lib/talk';
import { theme as t } from '../theme';
import { ThreadGraph, type ThreadConnection } from './thread-graph';
import { useState } from 'react';
import { Pressable } from '../components/feedback-pressable';

// きみの糸：旅を結び目にした1本の赤い糸。旅ごとに、本人が「合ってる」と答えた名前・大事にしていたもの・前とくらべての1文を並べる。
// 10/23 社長「ライフチャートみたいなの…浮き沈みがするもの…もっと適してる表し方があるならそっち」→ 良い・悪いの上下ではなく、何が変わったかを言葉で
// photoOf：旅の写真（本の目次と同じ1枚）。10/24 社長「過去のところから自分を比べるための…ライフチャートでもいいし…他の表現でもいい」→ 写真の並ぶ糸で、ひと目で旅の流れが見えるように
export function ThreadCard({ before, trips, photoOf, connections = [] }: { before: BeforeView | null; trips: ThreadTrip[]; photoOf?: (id: string) => string | null; connections?: ThreadConnection[] }) {
  const [showTrips,setShowTrips]=useState(false);
  return <View testID="thread" style={s.card}>
    <Text style={s.title}>思い出どうしを結ぶ糸</Text>
    <Text style={s.muted}>結び目は、ひとつの思い出。線のそばの言葉を押すと、もとの思い出と、きみの返事を見返せるよ。</Text>
    <ThreadGraph trips={trips} connections={connections} photoOf={photoOf}/>
    <Pressable accessibilityRole="button" accessibilityState={{expanded:showTrips}} onPress={()=>setShowTrips(value=>!value)} style={{minHeight:44,justifyContent:'center'}}><Text style={{color:t.color.action}}>思い出を順に見る　{showTrips?'⌃':'⌄'}</Text></Pressable>
    {showTrips && <View style={{ marginTop: 6 }}>
      {before && <Knot first last={trips.length === 0} title="その前" date={before.at.slice(0, 10)}>
        <Text style={s.small}>{BEFORE_QUESTIONS.slice(0, 2).map((q) => `${q.short}：${beforeLabel(q.key, before[q.key])}`).join('・')}</Text>
      </Knot>}
      {trips.map((trip, index) => <Knot key={trip.id} first={!before && index === 0} last={index === trips.length - 1} title={trip.title} date={trip.date} strong={index === trips.length - 1} photo={trip.heavy ? null : photoOf?.(trip.id) ?? null}>
        {!!trip.change && <Text style={s.change}>{trip.change}</Text>}
        {!!trip.label && <Text style={s.small}>この思い出のあなた：「{trip.label}」</Text>}
        {!!trip.valued && <Text style={s.small}>大事にしていたもの：{trip.valued}</Text>}
      </Knot>)}
    </View>}
  </View>;
}
function Knot({ title, date, first, last, strong = false, photo = null, children }: { title: string; date: string | null; first: boolean; last: boolean; strong?: boolean; photo?: string | null; children?: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: 12 }}>
    <View style={{ width: 18, alignItems: 'center' }}>
      <View style={[s.line, { top: first ? 12 : 0, bottom: last ? undefined : 0, height: last ? 12 : undefined }]} />
      <View style={[s.knot, strong && { backgroundColor: t.color.action }]} />
    </View>
    <View style={{ flex: 1, paddingBottom: last ? 0 : 16, gap: 3 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {!!photo && <Image source={{ uri: photo }} cachePolicy="memory" contentFit="cover" accessibilityIgnoresInvertColors style={s.photo} />}
        <Text style={{ flex: 1, lineHeight: 24 }}>{title}{date ? <Text style={s.date}>　{date.replaceAll('-', '.')}</Text> : null}</Text>
      </View>
      {children}
    </View>
  </View>;
}
const s = StyleSheet.create({
  card: { borderWidth: 1, borderColor: t.color.line, borderRadius: 18, padding: 16, backgroundColor: '#fffefc', gap: 4 },
  title: { fontSize: 18, lineHeight: 26 },
  muted: { color: t.color.muted, fontSize: 13, lineHeight: 21 },
  small: { color: t.color.muted, fontSize: 13, lineHeight: 21 },
  change: { fontSize: 14, lineHeight: 23, color: t.color.ink, backgroundColor: t.color.soft, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  date: { fontSize: 12, color: t.color.muted, fontFamily: t.font.latin },
  photo: { width: 52, height: 52, borderRadius: 10, borderWidth: 2, borderColor: '#fff', backgroundColor: t.color.warm },
  line: { position: 'absolute', width: 3, borderRadius: 2, backgroundColor: t.color.brand, opacity: .55 },
  knot: { marginTop: 6, width: 14, height: 14, borderRadius: 7, borderWidth: 2.5, borderColor: t.color.brand, backgroundColor: '#fff' },
});
