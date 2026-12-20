import { useMemo, useState } from 'react';
import { Asset } from 'expo-asset';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { RemoriActor } from '../components/remori-actor';
import { Screen } from '../components/journey-ui';
import type { ChatItem } from '../lib/chat';
import type { Media, TripSummary } from '../lib/page';
import { Conversation } from './conversation';
import { mockChatApi, reviewMemory } from './talk-review';
import { TripPageCard } from './trip-page-card';
import { returnFixture } from './return-review';
import { Home } from './home';
import { BooksTab } from './books-tab';
import { MapTab } from './map-tab';
import { MeTab } from './me-tab';
import { TabShell, type TabKey } from './main-tabs';

// 1024_03の開発Web限定の確認。実際の画面部品に見本を渡し、認証・AI・DBには接続しない。
export function FinalCheckReview({ mode }: { mode: string }) {
  const api = useMemo(() => mockChatApi('talk-live'), []);
  const media = useMemo<Media[]>(() => [require('../../assets/review/trip-1.jpeg'), require('../../assets/review/trip-2.jpeg')]
    .map((source, i) => ({ id: `photo-${i}`, kind: 'photo', url: Asset.fromModule(source).uri, takenAt: null, durationSec: null })), []);
  const [tab, setTab] = useState<TabKey>(mode === 'me' ? 'me' : 'remori');
  const data = useMemo(() => {
    const value = returnFixture('pending-thread');
    value.books[0].pages.forEach((page, i) => { page.memoryId = `thread-${i}`; });
    value.kizuki!.thread![1] = { ...value.kizuki!.thread![1], heavy: true, label: null, valued: null, change: null };
    if (mode === 'home-failed') value.kizuki!.insightFailed = true;
    return value;
  }, [mode]);
  const status = { ...data, hasRemori: true, remoriName: 'リモリ', selfName: 'あおい' };
  let content;
  if (mode === 'talk' || mode === 'pick') {
    const items: ChatItem[] = [
      { kind: 'memoreat', text: 'どんな旅だった？' }, { kind: 'me', text: '海へ行ったよ。' },
      { kind: 'memoreat', text: 'だれと行ったの？' }, { kind: 'me', text: '友だちと。' },
      { kind: 'memoreat', text: '心に残った場面は？' }, { kind: 'me', text: '夕方の海かな。' },
      { kind: 'memoreat', text: mode === 'pick' ? 'いちばん残したい場面を選んでね。[[pick]]' : '[[photo:1]]その海で、どんな時間を過ごしたの？[[choices:ゆっくり歩いた|話しながら|うまく言えない]]' },
    ];
    content = <Conversation api={api} pageId="preview-only" memory={reviewMemory} media={media} initialItems={items} name="リモリ" finished={async () => {}} />;
  } else if (mode.startsWith('page')) {
    const summary: TripSummary = { peakMediaId: 'photo-0', peakWords: '急がなくていいのが、うれしかった。', self: { label: '寄り道の案内係', reaction: mode === 'page-no' ? 'no' : 'yes', words: 'みんなについていった。' }, keep: 'また同じ友だちと、この海を歩きたい。' };
    content = <Screen title={reviewMemory.title!} subtitle="2026.09.14"><TripPageCard summary={summary} media={media} pageLabel="03ページ" /></Screen>;
  } else if (mode.startsWith('blink-')) {
    content = <Screen title="まばたきの確認"><RemoriActor pose={mode === 'blink-welcome' ? 'welcome' : 'normal'} width={320} height={320} /></Screen>;
  } else content = <TabShell tab={tab} select={setTab}>
    {tab === 'me' ? <MeTab status={status} email="you@example.com" api={api} saved={() => {}} account={() => {}} go={setTab} />
      : tab === 'books' ? <BooksTab status={status} scan={() => {}} retry={() => {}} />
      : tab === 'map' ? <MapTab status={status} preview />
      : <Home data={data} retry={() => {}} lock={() => {}} />}
  </TabShell>;
  return <SafeAreaInsetsContext.Provider value={{ top: 44, bottom: 34, left: 0, right: 0 }}>{content}</SafeAreaInsetsContext.Provider>;
}
