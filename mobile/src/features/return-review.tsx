import { useState } from 'react';
import { Asset } from 'expo-asset';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { Home } from './home';
import { homeFixture } from './home-review';
import { BooksTab } from './books-tab';
import { MapTab } from './map-tab';
import { TabShell, type TabKey } from './main-tabs';
import { applyCarry, applyChangeReaction } from '../lib/change-confirmation';
import type { HomeData } from '../lib/home';
import { View } from 'react-native';
import { TabPage } from './main-tabs';
import { ThreadCard } from './thread-card';
import { BookWindows } from '../components/book-windows';
import { HomeMap } from '../components/home-map';
import { groupPlaces } from '../lib/home';
import { Text } from '../components/ui';
import { Pressable } from '../components/feedback-pressable';
import { theme as t } from '../theme';

// 開発Web専用。現行の部品に固定データを渡し、外部通信をせずに前後を比較する。
export function returnFixture(mode: string): HomeData {
  const data = structuredClone(homeFixture);
  const count = mode.includes('empty') ? 0 : mode.includes('six') ? 6 : mode.split('-').includes('one') ? 1 : 3;
  const photos = [require('../../assets/review/trip-1.jpeg'), require('../../assets/review/trip-2.jpeg'), require('../../assets/review/trip-3.jpeg')];
  const templates = data.books.flatMap(book => book.pages);
  data.bookCount = 1;
  data.books = [{ id: 'review-book', volume: 1, pages: Array.from({ length: 6 }, (_, i) => ({ ...templates[i % templates.length], id: `page-${i}`, position: i + 1, status: i < count ? 'served' : null, photo: i < count ? Asset.fromModule(photos[i % 3]).uri : null })) }];
  data.kizuki = { talk: { state: 'waiting', availableAt: '2026-10-29T15:00:00Z' }, questions: [], changes: [],
    baseline: mode.includes('empty') ? null : { valued: '景色', role: '段取り役', unplanned: '立て直した', after: '名残おしい', at: '2026-05-01T00:00:00Z' },
    insight: count === 0 ? null : { id: 'return-now', createdAt: '2026-10-23T00:00:00Z', metaphor: 'きみは、寄り道のできる地図みたい。', meaning: '予定の外で見つけたものを、大切にしているのかも。', change: count === 1 ? '旅の前は段取り役を選んでいたけど、海では任せていたのかも。' : '川井キャンプ場では段取りをして、海ではその場に任せていたのかも。', trips: ['海まで、寄り道'], question: '次の旅で、予定の外に何を見つける？', reaction: mode.includes('pending') ? null : 'yes', carried: mode.includes('pending') ? null : 'keep' },
    insights: count < 2 ? [] : [{ id: 'return-past', createdAt: '2026-06-21T00:00:00Z', metaphor: 'きみは、道を照らす灯りみたい。', trips: ['川井キャンプ場の旅'], reaction: 'yes' }],
    thread: Array.from({ length: count }, (_, i) => ({ id: `thread-${i}`, title: templates[i % templates.length].title!, date: templates[i % templates.length].startDate, heavy: false, label: '寄り道を楽しんでいたのかも', valued: '景色', change: i === 0 ? null : '予定を決める旅から、その場に任せる旅へ。' })),
  };
  if (mode === 'pending-thread') {
    data.kizuki.insight!.aboutId = 'thread-2';
    data.kizuki.thread![2].change = data.kizuki.insight!.change;
  }
  return data;
}
export function ReturnReview({ mode }: { mode: string }) {
  const [data, setData] = useState(() => returnFixture(mode));
  const [tab, setTab] = useState<TabKey>(mode.includes('books') || mode === 'design-c' ? 'books' : mode.includes('map') ? 'map' : 'remori');
  const [knot, setKnot] = useState(2);
  const status = { ...data, hasRemori: true, remoriName: 'リモリ', selfName: 'あおい' };
  return <SafeAreaInsetsContext.Provider value={{ top: 44, bottom: 34, left: 0, right: 0 }}><TabShell tab={tab} select={setTab}>
    {mode === 'design-b' ? <TabPage title="きみの糸">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 3, borderColor: t.color.brand, paddingVertical: 20 }}>{data.kizuki!.thread!.map((trip, i) => <Pressable key={trip.id} onPress={() => setKnot(i)} accessibilityRole="button" accessibilityLabel={trip.title} style={{ width: 56, height: 56, borderRadius: 28, borderWidth: 2, borderColor: t.color.brand, backgroundColor: i === knot ? t.color.soft : '#fff', alignItems: 'center', justifyContent: 'center' }}><Text>{i + 1}</Text></Pressable>)}</View>
      <ThreadCard before={null} trips={[data.kizuki!.thread![knot]]} />
      <Text style={{ color: t.color.action }}>次の旅で、考えてみる問い</Text><Text>{data.kizuki!.insight!.question}</Text>
    </TabPage> : mode === 'design-c' ? <TabPage title="きみの本">
      <Text style={{ textAlign: 'center', color: t.color.action }}>あと3ページ、旅を結べるよ</Text>
      <View style={{ padding: 22, backgroundColor: '#fffdf7', borderWidth: 1, borderColor: t.color.gold, borderRadius: 18 }}><BookWindows book={data.books[0]} /></View>
      <Text style={{ fontSize: 20 }}>行った場所</Text><HomeMap places={groupPlaces(data.books)} preview height={250} />
      <Text style={{ color: t.color.action }}>結んだ旅を、もう一度見る</Text><Text>その旅のページにスマホをかざすと、思い出の動画と話したことが開くよ。</Text>
    </TabPage> : tab === 'books' ? <BooksTab status={status} scan={() => {}} retry={() => {}} /> : tab === 'map' ? <MapTab status={status} preview />
      : <Home data={data} retry={() => {}} lock={() => {}}
        answerChange={async (key, reaction) => { if (mode.includes('fail')) return false; setData(value => ({ ...value, ...applyChangeReaction(value, key, reaction) })); return true; }}
        carry={async (id, choice) => { setData(value => ({ ...value, ...applyCarry(value, id, choice) })); return true; }}
        saveBefore={async answers => { setData(value => ({ ...value, kizuki: { ...value.kizuki!, baseline: { ...answers, at: '2026-10-23T00:00:00Z' } } })); return true; }} />}
  </TabShell></SafeAreaInsetsContext.Provider>;
}
