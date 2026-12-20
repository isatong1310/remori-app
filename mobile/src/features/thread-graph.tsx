import { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Path } from 'react-native-svg';
import { Pressable } from '../components/feedback-pressable';
import { Text } from '../components/ui';
import { theme as t } from '../theme';

export type ThreadConnection = { id: string; from: string; to: string; text: string; confirmed: boolean; corrected?: boolean };
export type GraphTrip = { id: string; title: string; date: string | null; heavy: boolean; photo?: string | null };
// 過去の確認コードとの互換。実際の線は文字拡大後の結び目の位置から描く。
export function threadPosition(index: number): [number, number] { return [36, 32 + index * 140]; }

export function ThreadGraph({ trips, connections, photoOf }: { trips: GraphTrip[]; connections: ThreadConnection[]; photoOf?: (id: string) => string | null }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [positions, setPositions] = useState<Record<string, number>>({});
  const links = connections.filter(link => link.from !== link.to && trips.some(trip => trip.id === link.from && !trip.heavy) && trips.some(trip => trip.id === link.to && !trip.heavy));
  const status = (link: ThreadConnection) => link.corrected ? 'きみが言い直したこと' : link.confirmed ? '合ってると答えたこと' : 'まだぼくの仮説';
  const label = (trip: GraphTrip, index: number) => `${trip.date?.replaceAll('-', '.') ?? '日付なし'}・${index + 1}つ目の思い出`;
  return <View testID="thread-graph" style={{ gap: 14 }}>
    {!links.length && <View testID="thread-empty" style={s.empty}>
      <Image source={require('../../assets/remori/normal.webp')} contentFit="contain" style={{ width: 60, height: 60 }}/>
      <View style={{ flex: 1, gap: 6 }}><Text style={s.finding}>{trips.length === 0 ? 'まだ、結んだ思い出はないよ。' : trips.length === 1 ? 'いまは、ひとつの思い出の結び目だよ。' : '思い出は増えたけれど、つながることはまだ見つかっていないよ。'}</Text><Text style={s.hint}>2つ以上の思い出から、ぼくが見つけたことがあるときだけ点線を引くよ。</Text></View>
    </View>}
    <View style={{ position: 'relative' }}>
      {!!links.length && <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}><Svg width="72" height="100%">
        {links.map((link, index) => {
          const y = positions[link.from], v = positions[link.to];
          if (y === undefined || v === undefined) return null;
          const strong = link.confirmed || link.corrected;
          return <Path key={link.id} d={`M36 ${y} C${4 + (index % 3) * 5} ${y}, ${4 + (index % 3) * 5} ${v}, 36 ${v}`} stroke={t.color.action} strokeWidth={strong ? 3.6 : 1.6} strokeDasharray={strong ? undefined : '4 5'} fill="none"/>;
        })}
      </Svg></View>}
      {trips.map((trip, index) => {
        const photo = trip.heavy ? null : trip.photo ?? photoOf?.(trip.id);
        const incoming = links.filter(link => link.to === trip.id);
        return <View key={trip.id} onLayout={event => { const y = event.nativeEvent.layout.y + 30; setPositions(previous => previous[trip.id] === y ? previous : { ...previous, [trip.id]: y }); }} style={{ paddingBottom: 24, minHeight: 100 }}>
          <Pressable testID={`thread-knot-${index + 1}`} sound="select" accessibilityRole="button" accessibilityLabel={`${trip.title}、${label(trip, index)}。つながりを見る`} accessibilityState={{ selected: selected === trip.id }} onPress={() => setSelected(selected === trip.id ? null : trip.id)} style={s.trip}>
            <View style={[s.node, selected === trip.id && s.selected]}>
              {photo ? <Image testID={`thread-photo-${index + 1}`} source={{ uri: photo }} cachePolicy="memory" contentFit="cover" accessibilityIgnoresInvertColors style={s.photo}/> : <Text style={s.hint}>{trip.heavy ? '思い出' : '写真なし'}</Text>}
              <View style={s.knotMark}><Text style={s.knotNumber}>{index + 1}</Text></View>
            </View>
            <View style={{ flex: 1, gap: 3 }}><Text style={s.tripName}>{trip.title}</Text><Text style={s.hint}>{label(trip, index)}</Text></View>
          </Pressable>
          {incoming.map(link => <Pressable key={link.id} testID={`thread-link-${links.indexOf(link) + 1}`} accessibilityRole="button" accessibilityLabel={`${trips.find(item => item.id === link.from)?.title}と${trip.title}の糸。${status(link)}。${link.text}`} accessibilityState={{ expanded: selected === link.id }} onPress={() => setSelected(selected === link.id ? null : link.id)} style={[s.findingBox, { borderLeftWidth: link.confirmed || link.corrected ? 4 : 1.5, borderStyle: link.confirmed || link.corrected ? 'solid' : 'dashed' }]}>
            <Text style={s.hint}>結び目 {trips.findIndex(item => item.id === link.from) + 1} → {index + 1}</Text>
            <Text style={s.finding}>{link.text}</Text><Text style={s.hint}>{status(link)}</Text>
            {selected === link.id && <View testID="thread-link-detail" style={{ gap: 4, paddingTop: 8 }}><Text style={s.hint}>この糸の思い出</Text>{trips.map((source, sourceIndex) => source.id === link.from || source.id === link.to ? <Text key={source.id} style={s.hint}>{source.title}{'\n'}{label(source, sourceIndex)}</Text> : null)}</View>}
          </Pressable>)}
          {selected === trip.id && !links.some(link => link.from === trip.id || link.to === trip.id) && <Text testID="thread-detail" style={[s.hint, { marginLeft: 76, marginTop: 10 }]}>この思い出のつながりは、まだ見つかっていないよ。</Text>}
          {selected === trip.id && links.filter(link => link.from === trip.id).map(link => <View key={link.id} testID="thread-detail" style={s.findingBox}><Text style={s.hint}>{trips.find(item => item.id === link.to)?.title}との糸・{status(link)}</Text><Text>{link.text}</Text></View>)}
        </View>;
      })}
    </View>
    {!!links.length && <View style={{ gap: 6 }}><View style={s.legend}><View style={s.solid}/><Text style={s.hint}>合ってると答えた・言い直した</Text></View><View style={s.legend}><View style={s.dotted}/><Text style={s.hint}>まだぼくの仮説</Text></View></View>}
  </View>;
}
const s = StyleSheet.create({
  empty: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderBottomWidth: 1, borderColor: t.color.line },
  trip: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 64, paddingLeft: 8 },
  node: { width: 56, height: 56, borderRadius: 28, borderWidth: 1, borderColor: t.color.ink, backgroundColor: t.color.surface, alignItems: 'center', justifyContent: 'center' },
  selected: { borderColor: t.color.action, borderWidth: 2 }, photo: { width: 52, height: 52, borderRadius: 26 },
  knotMark: { position: 'absolute', bottom: -8, right: -8, minWidth: 24, minHeight: 24, paddingHorizontal: 4, paddingVertical: 2, borderRadius: 16, borderWidth: 1.5, borderColor: t.color.action, alignItems: 'center', justifyContent: 'center', backgroundColor: t.color.surface },
  knotNumber: { fontSize: 11, lineHeight: 18, color: t.color.action },
  tripName: { fontSize: 14, lineHeight: 23, color: t.color.ink }, hint: { color: t.color.muted, fontSize: 12, lineHeight: 21 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 8 }, solid: { width: 20, height: 3.6, backgroundColor: t.color.action }, dotted: { width: 20, borderTopWidth: 1.5, borderStyle: 'dotted', borderColor: t.color.action },
  findingBox: { marginLeft: 76, marginTop: 12, gap: 4, paddingLeft: 10, borderLeftColor: t.color.action },
  finding: { fontSize: 14, lineHeight: 24, color: t.color.ink },
});
