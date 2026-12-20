import { useMemo } from 'react';
import { Asset } from 'expo-asset';
import { AppRuntime } from './app-entry';
import { PageFlow } from './page-flow';
import { TalkFlow } from './talk-flow';
import { reviewMemory } from './remori-only-review';
import { ApiError, type CallApi } from '../lib/api';
import { openGrantMemory } from '../lib/open-grant';
import type { OwnerPage } from '../lib/page';
import type { HomeBook } from '../lib/home';

const noop = () => {};
const readTag = async () => ({ kind: 'remori' as const, id: 'test-remori' });
type ReviewControl = { calls: { path: string; body: unknown; proof: boolean }[]; release: () => void; expire: () => void };
declare global { var expiryReview: ReviewControl; }

// 開発Webの /review だけ。製品の画面・期限処理を使い、通信とNFCを固定データに差し替える。
export function SelfTestReview({ mode }: { mode: string }) {
  const api = useMemo(() => createApi(mode), [mode]);
  if (mode.startsWith('count') || mode === 'unlinked') return <AppRuntime api={api} userId="expiry-review" email="review@example.test" initialError={null} onTarget={noop} signOut={async () => {}} readTag={readTag}/>;
  if (mode.startsWith('talk')) return <TalkFlow userId="expiry-review" api={api} home={noop} readTag={readTag}/>;
  return <PageFlow pageId="index_test" userId="expiry-review" email="review@example.test" api={api} home={noop} signOut={noop} close={noop} readTag={readTag}/>;
}

function createApi(mode: string): CallApi {
  openGrantMemory.clear();
  const control: ReviewControl = { calls: [], release: noop, expire: () => openGrantMemory.clear() };
  globalThis.expiryReview = control;
  const grant = () => ({ token: 'fixture-grant', expiresAt: new Date(Date.now() + 1800_000).toISOString() });
  const publicMode = mode.startsWith('count') || mode === 'unlinked';
  if (!publicMode) openGrantMemory.accept(grant(), 'expiry-review');
  let linked = mode !== 'unlinked';
  const photo = Asset.fromModule(require('../../assets/review/landscape-1.webp')).uri;
  const page: OwnerPage = { state: 'owner', page: { id: 'test-page', position: 1 }, remoriName: 'リモリ', memory: { ...reviewMemory, status: mode === 'prepare' ? 'collecting' : mode === 'video' ? 'served' : mode === 'bind' ? 'simmering' : 'cooking' }, media: [{ id: 'photo-1', kind: 'photo', url: photo, takenAt: null, durationSec: null }], chat: [{ kind: 'memoreat', text: 'あの海で、何を話した？' }], video: ['video', 'bind'].includes(mode) ? { status: 'done', url: '/expiry-test.webm' } : null, quote: null };
  if (mode === 'insight') page.chat.push({ kind: 'insight', id: 'test-insight', label: '一緒にいる時間', sentence: '景色より、一緒にいることを大切にしたのかも。', reaction: null });
  const talk = { state: 'active', talkId: 'test-talk', phase: mode === 'talk-question' ? 'choice' : 'metaphor', items: mode === 'talk-question' ? [{ kind: 'offer', question: '景色と一緒にいる時間、どちらを大切にしたい？', sides: ['景色', '時間'] }] : [{ kind: 'remori', text: 'きみの旅は、小さな窓のようだね。' }] };
  const count = Number(mode.replace('count', '')) || 0;
  const books: HomeBook[] = Array.from({ length: Math.ceil(count / 6) }, (_, volume) => ({ id: `book-${volume}`, volume: volume + 1, pages: Array.from({ length: Math.min(6, count - volume * 6) }, (_, index) => ({ id: `index_${volume * 6 + index}`, position: index + 1, title: `旅 ${volume * 6 + index + 1}`, status: 'served', placeName: '鎌倉', photo, startDate: '2026-10-12', endDate: '2026-10-12', lat: 35.31, lng: 139.54 })) }));
  const wait = () => new Promise<void>(resolve => { control.release = resolve; });
  return (async (path, options = {}) => {
    control.calls.push({ path, body: options.body, proof: !!options.proof });
    if (path === '/api/owner/status') return { hasRemori: linked, books, bookCount: books.length, remoriName: 'リモリ', selfName: 'はる' };
    if (path === '/api/r/test-remori/open') { if (!linked) throw new ApiError('まだつながっていない', 409, 'UNLINKED'); return grant(); }
    if (path === '/api/r/test-remori/link') { linked = true; return { ok: true }; }
    if (mode === 'prepare' && path === '/api/p/index_test/view') return structuredClone({ ...page, page: { id: 'index_test', position: null }, chat: [] });
    if (!options.proof || !openGrantMemory.read('expiry-review')) throw new ApiError('もう一度、タッチしてね。', 403, 'NOT_OPENED');
    if (path === '/api/home') return { books, bookCount: books.length, remoriName: 'リモリ', selfName: 'はる', reflection: { tendencies: [], changes: [], trips: [] }, kizuki: null };
    if (path.endsWith('/open')) return { pageId: 'test-page' };
    if (path.endsWith('/view')) return structuredClone(page);
    if (path.endsWith('/chat')) {
      const body = options.body as { kind: string; text: string };
      if (mode === 'chat-saved') page.chat.push({ kind: 'me', text: body.text });
      await wait();
      if (mode !== 'chat-saved') page.chat.push({ kind: 'me', text: body.text });
      options.stream?.accepted(); options.stream?.event({ t: 'done' }); return;
    }
    if (path.endsWith('/bind')) { await wait(); page.memory!.status = 'served'; return { count: 1, firstTime: true, trips: [] }; }
    if (path.endsWith('/revisit')) return { ok: true };
    if (path === '/api/talk') return structuredClone(talk);
    throw Error(`未定義の検証通信: ${path}`);
  }) as CallApi;
}
