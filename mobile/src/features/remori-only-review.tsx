import { useState } from 'react';
import { Asset } from 'expo-asset';
import { BooksTab } from './books-tab';
import { RegisterTrip } from './register-trip';
import { TouchRemori } from './touch-remori';
import { FirstSteps, RemoriLocked, TabShell } from './main-tabs';
import { Intro } from './intro';
import { StartupScene } from '../components/startup-screen';
import { ScreenSkeleton } from '../components/loading';
import type { OwnerStatus } from '../lib/status';
import type { CallApi } from '../lib/api';
import type { Memory } from '../lib/page';
import { RemoriKnot } from '../components/remori-knot';
import { Screen, Heading, Note } from '../components/journey-ui';
import { BindTrip } from './bind-trip';

const noop = () => {};
const api = (async () => ({ ok: true })) as CallApi;
export const reviewMemory: Memory = { title: '海まで、寄り道', start_date: '2026-10-12', end_date: '2026-10-12', companions: 'friends', companions_note: null, place_name: '鎌倉', place_lat: 35.31, place_lng: 139.54, mode: 'short', status: 'collecting' };
export function RemoriOnlyReview({ mode }: { mode: string }) {
  const [register, setRegister] = useState(false);
  const photos = [require('../../assets/review/landscape-1.webp'), require('../../assets/review/landscape-2.webp'), require('../../assets/review/landscape-3.webp')];
  if (mode === 'intro') return <Intro done={noop} />;
  if (mode === 'startup') return <StartupScene expanded frameMs={1100} />;
  if (mode === 'first') return <FirstSteps status={{ hasRemori: false, selfName: 'はる', remoriName: null, bookCount: 0, books: [] }} email="review@example.test" scan={noop} account={noop} />;
  if (mode === 'tying') return <Screen title="海まで、寄り道" showBook={false}><Heading>この旅を、ぼくに結ぼう。</Heading><RemoriKnot active frameMs={450} /><Note>赤い糸が、胸のあわじ結びへ。</Note></Screen>;
  if (mode === 'complete') return <BindTrip api={api} pageId="preview" pageLabel="06ページ" memory={{ ...reviewMemory, status: 'served' }} video={null} initialStep="complete" initialResult={{ count: 6, firstTime: true, trips: Array.from({ length: 6 }, (_, i) => ({ pageId: `index_${i}`, title: `旅 ${i + 1}`, placeName: ['奥多摩', '鎌倉', '箱根'][i % 3], photo: Asset.fromModule(photos[i % 3]).uri })) }} refresh={async () => {}} />;
  const status: OwnerStatus = { hasRemori: true, selfName: 'はる', remoriName: 'リモリ', bookCount: 1, books: [{ id: 'book', volume: 1, pages: photos.map((photo, i) => ({ id: `index_review${i}`, position: i + 1, title: ['川の音を聞いた日', '海まで、寄り道', '秋の小さな旅'][i], placeName: ['奥多摩', '鎌倉', '箱根'][i], startDate: '2026-10-12', endDate: '2026-10-12', status: i === 2 ? 'collecting' : 'served', lat: null, lng: null, photo: Asset.fromModule(photo).uri })) }] };
  if (mode === 'register' || register) return <RegisterTrip api={api} initial={reviewMemory} pageId="new" pageLabel="アプリに旅を残す" done={async () => {}} cancel={() => setRegister(false)} preview />;
  if (mode === 'touch') return <TouchRemori api={api} userId="review" done={async () => {}} back={noop} />;
  if (mode === 'loading') return <ScreenSkeleton shape="home" frameMs={1100} />;
  if (mode === 'locked') return <TabShell tab="remori" select={noop}><RemoriLocked hasRemori status={status} scan={noop} /></TabShell>;
  return <TabShell tab="books" select={noop}><BooksTab status={status} scan={noop} register={() => setRegister(true)} open={noop} retry={noop} /></TabShell>;
}
