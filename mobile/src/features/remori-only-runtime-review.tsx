import { useMemo } from 'react';
import { Asset } from 'expo-asset';
import { AppRuntime } from './app-entry';
import { ApiError, type CallApi } from '../lib/api';
import type { OwnerPage } from '../lib/page';
import { reviewMemory } from './remori-only-review';
import { openGrantMemory } from '../lib/open-grant';

// 開発Web専用。画面は実際のRuntimeを使い、認証・NFC・通信だけを差し替える。
export function RemoriOnlyRuntimeReview({ fresh = false }: { fresh?: boolean }) {
  const api = useMemo(() => createReviewApi(fresh), [fresh]);
  return <AppRuntime userId="single-review" email="review@example.test" api={api} signOut={async () => {}} onTarget={() => {}} initialError={null} readTag={async () => ({ kind: 'remori', id: 'review-remori' })} />;
}
// 検証用の通信先の状態。Reactの画面状態とは分け、実APIの保存と再取得を再現する。
function createReviewApi(fresh: boolean): CallApi {
    openGrantMemory.clear();
    let registered = !fresh;
    const media = [require('../../assets/review/landscape-1.webp'), require('../../assets/review/landscape-2.webp')].map((photo, i) => ({ id: `photo-${i}`, kind: 'photo' as const, url: Asset.fromModule(photo).uri, takenAt: '2026-10-12T12:00:00Z', durationSec: null }));
    const page: OwnerPage = { state: 'owner', page: { id: 'secret-page', position: 1 }, remoriName: 'リモリ', memory: { ...reviewMemory }, media, chat: [{ kind: 'memoreat', text: 'あの日、いちばん心に残った景色は？' }], video: null, quote: null };
    return (async (path, options = {}) => {
      if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      if (path === '/api/owner/status') return { hasRemori: true, bookCount: registered ? 1 : 0, selfName: 'はる', remoriName: 'リモリ', books: registered ? [{ id: 'book', volume: 1, pages: [{ id: 'index_review', position: 1, title: page.memory!.title, status: page.memory!.status, placeName: '鎌倉', photo: media[0].url, startDate: '2026-10-12', endDate: '2026-10-12', lat: null, lng: null }] }] : [] };
      if (path === '/api/trips') {
        const input = (options.body as { trip: { title: string; startDate: string; endDate: string; companions: 'friends'; placeName: string } }).trip;
        registered = true; page.memory = { ...reviewMemory, title: input.title, start_date: input.startDate, end_date: input.endDate, companions: input.companions, place_name: input.placeName }; page.media = [];
        return { tripId: 'index_review' };
      }
      if (path.endsWith('/r/review-remori/open')) return { token: 'review-only', expiresAt: new Date(Date.now() + 1800_000).toISOString() };
      if (path === '/api/p/index_review/view') return { ...page, page: { id: 'index_review', position: null }, chat: [] };
      if (!options.proof) throw new ApiError('ぼくの底に、タッチしてね。', 403, 'NOT_OPENED');
      if (path === '/api/trips/index_review/open') return { pageId: 'secret-page' };
      if (path === '/api/p/secret-page/status') { page.memory!.status = 'cooking'; return { status: 'cooking' }; }
      if (path === '/api/p/secret-page/view') return { ...page };
      throw new Error(`見本にない通信: ${path}`);
    }) as CallApi;
}
