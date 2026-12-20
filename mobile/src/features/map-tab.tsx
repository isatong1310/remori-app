import { useWindowDimensions, View } from 'react-native';
import { HomeMap } from '../components/home-map';
import { Text } from '../components/journey-ui';
import { groupPlaces, tripDates, tripName } from '../lib/home';
import { mapCredits } from '../lib/home-map';
import type { OwnerStatus } from '../lib/status';
import { theme as t } from '../theme';
import { TabPage, tabStyles } from './main-tabs';

// マップのタブ：思い出の場所を地図に（10/23 社長「本リモリ自分ってところにマップっていうところ追加して、マップになんかマッピングしてほしい」）。
// 出すのは目次と同じ（旅の名前・日付・場所）。動画と話したことは、REMORIにさわって開く
export function MapTab({ status, preview = false }: { status: OwnerStatus | null; preview?: boolean }) {
  const { height } = useWindowDimensions();
  const places = status ? groupPlaces(status.books) : [];
  const tripCount = places.reduce((n, p) => n + p.trips.length, 0);
  return <TabPage title="思い出の場所">
    {places.length === 0 ? <View style={tabStyles.card}><Text style={{ lineHeight: 26 }}>思い出を登録すると、思い出の場所がここの地図に出るよ。</Text></View> : <>
      <Text style={{ textAlign: 'center', color: t.color.muted }}>{places.length}か所・{tripCount}つの思い出</Text>
      <View>
        <HomeMap places={places} preview={preview} height={Math.round(Math.max(260, Math.min(460, height * 0.48)))} />
        <Text style={{ position: 'absolute', bottom: 0, left: 1, right: 1, fontSize: 11, lineHeight: 18, paddingHorizontal: 8, paddingVertical: 3, color: t.color.muted, backgroundColor: '#fffefce8', borderBottomLeftRadius: 18, borderBottomRightRadius: 18 }}>{mapCredits}</Text>
      </View>
      <View style={tabStyles.card}>
        {places.map((place) => <View key={place.id} style={{ gap: 4, paddingVertical: 6, borderBottomWidth: 1, borderColor: '#eee5d9' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: t.color.brand }} /><Text style={{ flex: 1, fontSize: 17 }}>{place.name}</Text><Text style={{ color: t.color.muted }}>{place.trips.length}つの思い出</Text></View>
          {place.trips.map((trip) => <Text key={trip.id} style={{ marginLeft: 17, fontSize: 14, lineHeight: 22, color: t.color.muted }}>{tripName(trip)}{tripDates(trip) ? `　${tripDates(trip)}` : ''}</Text>)}
        </View>)}
      </View>
    </>}
  </TabPage>;
}
