import { View } from 'react-native';
import { Pressable } from '../components/feedback-pressable';
import { Text, TextButton } from '../components/journey-ui';
import type { CallApi } from '../lib/api';
import { groupPlaces, homeTrips } from '../lib/home';
import { firstStepsDone, type OwnerStatus } from '../lib/status';
import { theme as t } from '../theme';
import { FirstStepsList, Row, TabPage, tabStyles } from './main-tabs';
import { SelfName } from './self-name';
import { useState } from 'react';
import { NotificationSettings } from '../components/notification-settings';
import { FeedbackControls } from '../components/feedback-controls';
import { Intro } from './intro';
import { useScreenBack } from '../lib/use-screen-back';

// じぶんのタブ：呼び名・使い方・アカウント（10/23 社長「アカウントのところが分かりにくい」「プロフィールの方に」）
// 10/24 社長「自分ってところでなんかリモリ…他できることを増やしたり」→ きみの記録（数）と、使い方から各タブへ
export function MeTab({ status, email, api, userId, saved, scan, account, go, back }: { userId?:string; status: OwnerStatus | null; email: string; api: CallApi; saved: (name: string) => void; scan?: () => void; account: () => void; back?: () => void; go?: (tab: 'home' | 'books' | 'map' | 'remori') => void }) {
  const [editing, setEditing] = useState(false);
  const [intro, setIntro] = useState(false);
  useScreenBack(!editing && !intro ? back : undefined);
  if (intro) return <Intro again done={() => setIntro(false)} />;
  if (editing) return <SelfName account api={api} back={() => setEditing(false)} done={async (name) => { saved(name); setEditing(false); }} />;
  const tripCount = status ? homeTrips(status.books).length : 0;
  return <TabPage title="じぶん・設定">
    <View style={tabStyles.card}>
      <Row label="呼び名" value={status?.selfName ?? 'まだ教えてもらっていないよ'} action={<Pressable accessibilityRole="button" accessibilityLabel="呼び名を変える" onPress={() => setEditing(true)} style={{ minHeight: 44, minWidth: 56, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: t.color.action }}>変える</Text></Pressable>} />
      <Row label="REMORI" value={!status ? '—' : status.hasRemori ? status.remoriName ?? 'つないだよ' : 'まだつないでいないよ'} />
      <Row label="本" value={status ? `${status.bookCount}冊・思い出${tripCount}つ` : '—'} />
      <Row label="ログイン" value={email} />
    </View>
    <View style={tabStyles.card}><FeedbackControls /></View>
    {userId && <View style={tabStyles.card}><NotificationSettings userId={userId} api={api}/></View>}
    <Link label="アカウント・お問い合わせ" onPress={account} />
    {status && !firstStepsDone(status) && <FirstStepsList status={status} compact scan={scan} register={() => go?.('home')} />}
    {status && <MyRecord status={status} />}
    <View testID="how-to" style={tabStyles.card}>
      <Text style={{ fontSize: 18 }}>使い方</Text>
      <HowTo n={1} title="思い出を残す" text="「ホーム」で日付・だれと・場所を登録して、写真を選ぼう。話すときはREMORIにさわってね。6つの思い出で、アプリの中に1冊の本ができるよ。" onPress={go && (() => go('home'))} />
      <HowTo n={2} title="結んだ思い出を、もう一度見る" text="目次から思い出を選んで、REMORIの底にかざしてね。さわってから30分、思い出の動画と話したことを開けるよ。" onPress={go && (() => go('books'))} />
      <HowTo n={3} title="「いまのきみ」を見る" text="REMORIの底（キノコのフタ）にかざすと、思い出をまとめて見た「いまのきみ」と「きみの糸」が見られるよ。思い出が増えるほど、変わってきたことが見えてくる。" onPress={go && (() => go('remori'))} />
      <HowTo n={4} title="思い出の場所を見る" text="「振り返る」の「地図」に、思い出の場所が出るよ。" onPress={go && (() => go('map'))} />
    </View>
    <Link label="REMORIについて（はじめの説明）" onPress={() => setIntro(true)} />
  </TabPage>;
}
function HowTo({ n, title, text, onPress }: { n: number; title: string; text: string; onPress?: () => void }) {
  const [expanded, setExpanded] = useState(false);
  return <View style={{ borderTopWidth: 1, borderColor: t.color.line }}>
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 10 }}>
      <Text aria-hidden style={{ fontSize: 14, color: t.color.action }}>{n}</Text>
      <Text style={{ flex: 1, lineHeight: 25 }}>{title}</Text>
      <Text aria-hidden style={{ fontSize: 22, color: t.color.action }}>{expanded ? '−' : '＋'}</Text>
    </Pressable>
    {expanded && <View style={{ paddingBottom: 12, gap: 6 }}>
      <Text style={{ fontSize: 14, lineHeight: 24, color: t.color.muted }}>{text}</Text>
      {onPress && <TextButton onPress={onPress}>{n === 4 ? '地図へ' : n === 3 ? 'いまのきみへ' : n === 1 ? 'ホームへ' : '振り返るへ'}</TextButton>}
    </View>}
  </View>;
}
// きみの記録：旅の数・思い出の場所・結んだページ・はじめての旅から（目次と同じ情報だけ。中身は出さない）
function MyRecord({ status }: { status: OwnerStatus }) {
  const pages = status.books.flatMap((b) => b.pages).filter((p) => p.status !== null);
  const bound = pages.filter((p) => p.status === 'served').length;
  const places = groupPlaces(status.books).length;
  const first = pages.map((p) => p.startDate).filter((d): d is string => !!d).sort()[0];
  const [now] = useState(() => Date.now());
  const days = first ? Math.max(0, Math.floor((now - Date.parse(`${first}T00:00:00+09:00`)) / 86_400_000)) : null;
  const items = [{ n: pages.length, unit: 'つ', label: '思い出' }, { n: places, unit: 'か所', label: '思い出の場所' }, { n: bound, unit: 'ページ', label: '結んだページ' }, ...(days !== null ? [{ n: days, unit: '日', label: 'はじめての思い出から' }] : [])];
  return <View testID="my-record" style={tabStyles.card}>
    <Text accessibilityRole="header" style={{ fontSize: 18 }}>きみの記録</Text>
    {pages.length === 0 && <Text style={{ fontSize: 14, lineHeight: 24, color: t.color.muted }}>思い出をREMORIに結ぶと、ここに記録が増えていくよ。</Text>}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{items.map((item) => <View key={item.label} style={{ flexGrow: 1, minWidth: '45%', padding: 10, borderRadius: 12, backgroundColor: t.color.warm, gap: 2 }}>
      <Text style={{ fontSize: 12, color: t.color.muted }}>{item.label}</Text>
      <Text><Text style={{ fontSize: 24, lineHeight: 30, fontFamily: t.font.latin, color: t.color.action }}>{item.n}</Text><Text style={{ fontSize: 13 }}> {item.unit}</Text></Text>
    </View>)}</View>
  </View>;
}
function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={tabStyles.link}><Text style={{ flexShrink: 1 }}>{label}</Text><Text style={{ fontSize: 24, lineHeight: 26, color: t.color.action }}>›</Text></Pressable>;
}
