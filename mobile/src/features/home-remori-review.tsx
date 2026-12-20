import { useMemo } from 'react';
import { Asset } from 'expo-asset';
import { AppRuntime } from './app-entry';
import { BindTrip } from './bind-trip';
import { RegisterTrip } from './register-trip';
import { MeetAgain } from './meet-again';
import { CollectMedia } from './collect-media';
import { ScreenSkeleton } from '../components/loading';
import { BooksTab } from './books-tab';
import { TabShell } from './main-tabs';
import { ApiError, type CallApi } from '../lib/api';
import type { HomeData } from '../lib/home';
import type { OwnerStatus } from '../lib/status';
import type { OwnerPage } from '../lib/page';
import { emptyDraft } from '../lib/collection';
import { openGrantMemory } from '../lib/open-grant';
import { reviewMemory } from './remori-only-review';
import { reviewChat } from './talk-review';

// 開発Web専用。実画面を使い、通信・NFCだけを架空の境界へ差し替える。
function fixture(fresh: boolean, mode: string) {
  openGrantMemory.clear();
  const requests: { path: string; method?: string }[] = [];
  if (typeof window !== 'undefined') (window as typeof window & { homeRemoriRequests: typeof requests }).homeRemoriRequests = requests;
  const photos = [require('../../assets/review/landscape-1.webp'), require('../../assets/review/landscape-2.webp'), require('../../assets/review/landscape-3.webp')];
  const media = photos.map((photo, i) => ({ id: `photo-${i}`, kind: 'photo' as const, url: Asset.fromModule(photo).uri, takenAt: i === 2 ? null : `2026-10-${12 + i}T01:00:00Z`, durationSec: null }));
  const status: OwnerStatus = { hasRemori: true, selfName: 'はる', remoriName: 'リモリ', bookCount: fresh ? 0 : 1, books: fresh ? [] : [{ id: 'book', volume: 1, pages: [2, 0, 1].map((i, position) => ({ id: `index_review${i}`, position: position + 1, title: ['川の音を聞いた日', '海まで、寄り道', '秋の小さな旅'][i], placeName: ['奥多摩', '鎌倉', '箱根'][i], startDate: `2026-${['06', '09', '10'][i]}-12`, endDate: null, photo: media[i].url, lat: null, lng: null, status: i === 2 ? 'collecting' : 'served' })) }] };
  const page: OwnerPage = { state: 'owner', page: { id: 'secret-page', position: 3 }, remoriName: 'リモリ', memory: { ...reviewMemory, status: 'served' }, media, chat: reviewChat, video: null, quote: null };
  if (mode === 'flow-bind') {
    openGrantMemory.accept({ token: 'review-only', expiresAt: new Date(Date.now() + 1800_000).toISOString() }, 'home-remori-review');
    page.memory!.status = 'simmering';
    page.video = { status: 'done', url: Asset.fromModule(require('../../assets/review/video.mp4')).uri };
  }
  let binds = 0, registrations = 0;
  const api = (async (path, options = {}) => {
    requests.push({ path, method: options.method });
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (path === '/api/owner/status') return status;
    if (path === '/api/r/review-remori/open') return { token: 'review-only', expiresAt: new Date(Date.now() + 1800_000).toISOString() };
    if (path === '/api/geocode') return { results: [] };
    if (path === '/api/trips') { registrations++; return { tripId: 'index_review2' }; }
    if (path === '/api/p/index_review2/view') return { ...page, page: { id: 'index_review2', position: null }, memory: { ...reviewMemory, status: 'collecting' }, media: registrations ? [] : media, chat: [] };
    if (!options.proof && !path.endsWith('/bind')) throw new ApiError('ぼくの底に、タッチしてね。', 403, 'NOT_OPENED');
    if (path === '/api/home') return { ...status, reflection: { tendencies: mode === 'navigation' ? [{ text: '寄り道の余白を、大切にしているのかも。', trips: ['海まで、寄り道'] }] : [], changes: [], trips: [] } } satisfies HomeData;
    if (path.endsWith('/open')) return { pageId: 'secret-page' };
    if (path.endsWith('/status')) { page.memory!.status = 'cooking'; return { status: 'cooking' }; }
    if (path.endsWith('/view')) return page;
    if (path.endsWith('/bind')) {
      binds++;
      if (mode === 'bind-error' && binds === 1) throw new Error('通信を確かめて、もう一度ためしてね。');
      if (mode === 'bind-delay') await new Promise(resolve => setTimeout(resolve, 1500));
      page.memory!.status = 'served';
      if (status.books[0]) status.books[0].pages[0].status = 'served';
      return { count: 1, firstTime: true, trips: [] };
    }
    if (path.endsWith('/revisit')) return { ok: true };
    throw new Error(`見本にない通信: ${path}`);
  }) as CallApi;
  return { api, status, page, media };
}
export function HomeRemoriReview({ mode }: { mode: string }) {
  const data = useMemo(() => fixture(mode === 'first', mode), [mode]);
  const noop = () => {};
  if (mode === 'loading') return <ScreenSkeleton shape="page" />;
  if (mode === 'shelf') return <TabShell tab="books" select={noop}><BooksTab status={data.status} scan={noop} retry={noop} open={noop} /></TabShell>;
  if (mode === 'register') return <RegisterTrip api={data.api} pageId="new" pageLabel="アプリに旅を残す" initial={reviewMemory} initialStep={3} done={async () => {}} preview />;
  if (mode.startsWith('bind') || mode === 'bound') return <BindTrip api={data.api} pageId="preview" pageLabel="03ページ" memory={{ ...reviewMemory, status: 'simmering' }} video={null} poster={data.media[0].url} initialStep={mode === 'bound' ? 'bound' : 'ready'} initialResult={{ count: 1, firstTime: true, trips: [] }} refresh={async () => {}} />;
  if (mode === 'read') return <MeetAgain api={data.api} view={data.page} />;
  if (mode === 'photos') return <CollectMedia api={data.api} pageId="preview" userId="review" memory={reviewMemory} media={data.media} edit={noop} refresh={async () => {}} device={{ load: async () => emptyDraft(), save: async () => {}, pick: async () => ({ items: [], messages: [] }), put: async () => {}, discard: async () => {} }} />;
  return <AppRuntime userId="home-remori-review" email="review@example.test" api={data.api} initialTarget={mode === 'flow-bind' ? { kind: 'page', id: 'secret-page' } : mode === 'first' ? { kind: 'remori', id: 'review-remori' } : undefined} onTarget={noop} initialError={null} signOut={async () => {}} readTag={async () => ({ kind: 'remori', id: 'review-remori' })} />;
}
