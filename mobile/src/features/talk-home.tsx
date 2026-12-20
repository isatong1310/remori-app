import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { Button, ErrorLine, Text } from '../components/journey-ui';
import { RemoriActor, type RemoriPose } from '../components/remori-actor';
import { homeTrips, memoryContinuation, tripDates, tripName } from '../lib/home';
import type { OwnerStatus } from '../lib/status';
import { useTextLayout } from '../lib/text-layout';
import { theme as t } from '../theme';
import { TabPage, tabStyles } from './main-tabs';
import { DeleteTrip } from './delete-trip';
import { canDeleteTrip } from '../lib/delete-trip';
import type { CallApi } from '../lib/api';

// デザイン部の1030_03の透過素材。指の向く先に登録ボタンを置く。
const invitationPose: RemoriPose = 'pointsDown';
export function TalkHome({ status, register, open, scan, opened, error, api, userId, deleted }: { status: OwnerStatus; register: () => void; open: (id: string) => void; scan: () => void; opened: boolean; error?: string | null; api?: CallApi; userId?: string; deleted?: (id: string) => void }) {
  const { height, largeText } = useTextLayout();
  const size = largeText ? 138 : height < 740 ? 208 : 258;
  const unfinished = homeTrips(status.books).filter(page => page.status !== 'served');
  return <TabPage quiet title={status.selfName ? `おかえり、${status.selfName}。` : 'おかえり。'}>
    {unfinished.length > 0 && <View style={{ gap: 12 }}>
      <Text accessibilityRole="header" style={{ fontSize: 17 }}>つづきから、はじめよう</Text>
      {unfinished.map(page => <View key={page.id} style={tabStyles.card}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          {page.photo && <Image source={{ uri: page.photo }} contentFit="cover" style={{ width: 60, height: 60, borderRadius: 12 }} />}
          <View style={{ flex: 1, gap: 4 }}><Text style={{ fontSize: 18, lineHeight: 27 }}>{tripName(page)}</Text><Text style={{ fontSize: 12, color: t.color.muted }}>{tripDates(page)}</Text></View>
        </View>
        <Button secondary onPress={() => open(page.id)}>{memoryContinuation(page)}</Button>
        {api && userId && canDeleteTrip(page.status) && <DeleteTrip api={api} reference={page.id} userId={userId} title={tripName(page)} done={() => deleted?.(page.id)} />}
      </View>)}
    </View>}
    {unfinished.length === 0 && <View testID="talk-home-invitation" style={s.invitation}>
      <View style={s.speech}><Text accessibilityRole="header" style={s.call}>あの日を、{'\n'}話そう。</Text></View>
      <RemoriActor pose={invitationPose} width={size} height={size} testID="home-remori" />
    </View>}
    <Button secondary={unfinished.length > 0} onPress={register}>{unfinished.length > 0 ? '別の思い出を登録する' : '思い出を登録する'}</Button>
    <Text style={s.note}>日付と写真を選んで、あの日の話をしよう。</Text>
    <ErrorLine>{error}</ErrorLine>
    <View style={s.touchNote}>
      <Text style={{ fontSize: 14, lineHeight: 23, color: t.color.muted }}>{opened ? 'いま、ぼくと話せるよ。' : '準備はアプリで。話すときは、ぼくにさわってね。'}</Text>
      {!opened && <Button secondary onPress={scan}>REMORIの底を読み取る</Button>}
    </View>
  </TabPage>;
}
const s = StyleSheet.create({
  invitation: { alignItems: 'center', gap: 0, backgroundColor: 'transparent', marginHorizontal: -20, paddingTop: 5, paddingBottom: 0, overflow: 'hidden' },
  speech: { alignSelf: 'flex-start', maxWidth: '90%', paddingHorizontal: 24, paddingTop: 12, paddingBottom: 4 },
  call: { fontSize: 26, lineHeight: 37.7, textAlign: 'left' },
  note: { fontSize: 13, lineHeight: 22, textAlign: 'center', color: t.color.muted },
  touchNote: { paddingVertical: 20, borderTopWidth: 1, borderColor: t.color.line, gap: 12 },
});
