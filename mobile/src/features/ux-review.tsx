import { useMemo, useState } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { createApi } from '../lib/api';
import { openGrantMemory } from '../lib/open-grant';
import type { OwnerStatus } from '../lib/status';
import type { TagTarget } from '../lib/tag-url';
import type { OwnerPage } from '../lib/page';
import { AppRuntime } from './app-entry';
import { FirstSteps, RemoriLocked, TabShell, type TabKey } from './main-tabs';
import { BooksTab } from './books-tab';
import { MapTab } from './map-tab';
import { MeTab } from './me-tab';
import { Intro } from './intro';
import { SignIn } from './sign-in';
import { Home } from './home';
import { homeFixture } from './home-review';
import { PageFlow } from './page-flow';
import { applyCarry, applyChangeReaction } from '../lib/change-confirmation';
import type { HomeData } from '../lib/home';
import { SelfNameGate } from './self-name';
import { Asset } from 'expo-asset';

// /review の開発Web限定。外部API・認証・NFCに接続せず、本番と同じ部品を描画する。
function fixture(mode: string) {
  let home: HomeData = { ...structuredClone(homeFixture), selfName: 'あおい', remoriName: 'リモリ' };
  home.books[0].pages = home.books[0].pages.slice(0, 1);
  // 1026_01：同じ写真・位置・空きページで、目次の改善前後を比較する。
  if (mode.startsWith('index-')) {
    const photos = [require('../../assets/review/landscape-1.webp'), require('../../assets/review/landscape-2.webp'), require('../../assets/review/landscape-3.webp')];
    const titles = ['海まで、寄り道', '山道を、ゆっくり', '夕暮れの街歩き', '雨の日の喫茶店', '島で過ごす休日', 'また、この海へ'];
    home.books = [{ id: 'index-book', volume: 1, pages: titles.map((title, i) => ({ ...home.books[0].pages[0], id: `index-${i + 1}`, position: i + 1, title, placeName: null, startDate: `2026-${String(i + 4).padStart(2, '0')}-14`, endDate: `2026-${String(i + 4).padStart(2, '0')}-14`,
      status: mode === 'index-empty' || (mode === 'index-mixed' && [1, 4, 5].includes(i)) ? null : mode === 'index-mixed' && i === 2 ? 'cooking' : 'served',
      photo: i === 3 ? null : Asset.fromModule(photos[i % 3]).uri,
    })) }];
    home.bookCount = 1;
  }
  home.kizuki = { talk: { state: 'none' }, questions: [], changes: [], insight: {
    id: 'review-insight', createdAt: '2026-10-23T00:00:00Z', metaphor: 'きみは、寄り道のできる地図みたい。', meaning: '予定の外で見つけたものを、大切にしているのかも。', change: '',
    question: '次の旅で、予定の外に何を見つける？', trips: ['海まで、寄り道'], reaction: null, carried: null,
  }, insights: [] };
  // 1025_04：旅数と満杯の本の確認用。製品のAPIや本物の所有権には接続しない。
  const countMatch = mode.match(/^(?:runtime-count-(0|1|2|3|6)|new-book)$/);
  if (countMatch) {
    const count = Number(countMatch[1] ?? 6);
    const sample = home.books[0].pages[0];
    home.books = [{ id: 'review-full-book', volume: 1, pages: Array.from({ length: 6 }, (_, i) => ({
      ...sample, id: `review-page-${i + 1}`, position: i + 1,
      status: i < count ? 'served' : null, title: i < count ? `旅${i + 1}` : null,
    })) }];
    home.bookCount = 1;
    home.reflection = { tendencies: [], changes: [], trips: [] };
    home.kizuki.insight = count === 0 ? null : {
      ...home.kizuki.insight!, trips: Array.from({ length: Math.min(count, 3) }, (_, i) => `旅${i + 1}`),
      meaning: '旅1では、寄り道で見つけた景色を大切にしていたのかも。',
      change: count > 1 ? '旅1と旅2では、予定よりもその場の気持ちを大切にするようになったのかも。' : '',
    };
  }
  const empty = ['first', 'runtime-first', 'runtime-name', 'locked-empty'].includes(mode);
  const status: OwnerStatus = { bookCount: empty ? 0 : home.bookCount, books: empty ? [] : home.books, hasRemori: !empty, remoriName: home.remoriName, selfName: ['runtime-name', 'fresh-name', 'skipped-name'].includes(mode) ? null : home.selfName ?? null };
  if (mode === 'remori-only') { status.books = []; status.bookCount = 0; }
  if (empty || mode === 'remori-only') home = { ...home, books: [], bookCount: 0, kizuki: null };
  let remoriName: string | null = countMatch ? home.remoriName : null;
  let newBookLinked = false;
  let statusFailures = mode === 'runtime-error' ? 1 : 0;
  let homeFailures = mode === 'runtime-home-error' ? 1 : 0;
  let linked = mode !== 'runtime-first';
  const calls: { path: string; body: unknown; proof: string | null }[] = [];
  const control = { calls, delay: 0, forbidden: false, target: { kind: 'remori', id: 'preview-remori' } as TagTarget | null,
    expire: () => openGrantMemory.clear() };
  Object.assign(globalThis, { uxReview: control });
  const api = createApi({ auth: { getSession: async () => ({ access_token: 'preview-only', expires_at: 9999999999, user: { id: 'ux-review' } }), refreshSession: async () => null, unauthorized: async () => {} }, fetcher: async (url, init) => {
    const path = new URL(String(url)).pathname;
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ path, body, proof: new Headers(init?.headers).get('x-remori-open') });
    if (control.delay) await new Promise(resolve => setTimeout(resolve, control.delay));
    if (path === '/api/owner/status') {
      if (statusFailures-- > 0) return Response.json({ error: 'いまは読み込めなかったよ。もう一度、確かめてみよう。' }, { status: 503 });
      return Response.json(status);
    }
    if (path.endsWith('/open')) {
      if (control.forbidden) return Response.json({ error: 'ほかの人のREMORIだよ。', errorCode: 'OTHER_OWNER' }, { status: 403 });
      if (!linked) return Response.json({ error: 'まだつないでいないよ。' }, { status: 409 });
      return Response.json({ token: 'preview-proof', expiresAt: new Date(Date.now() + 30 * 60_000).toISOString() });
    }
    if (countMatch && path === '/api/p/review-new-page/link') {
      newBookLinked = true;
      status.books = [...status.books, { id: 'review-new-book', volume: 2, pages: [] }]; status.bookCount++;
      return Response.json({ ok: true });
    }
    if (path.endsWith('/link')) { linked = true; status.hasRemori = true; return Response.json({ ok: true }); }
    if (path === '/api/home') {
      if (homeFailures-- > 0) return Response.json({ error: 'きみの旅を、いまは読み込めなかったよ。' }, { status: 503 });
      return Response.json(home);
    }
    if (path === '/api/owner/self-name') { status.selfName = body.name; return Response.json({ ok: true }); }
    if (path === '/api/owner/name') { remoriName = body.name; return Response.json({ ok: true }); }
    if (countMatch && path === '/api/p/review-new-page/view' && !newBookLinked) return Response.json({ state: 'unlinked' });
    if (path.endsWith('/view')) return Response.json({ state: 'owner', page: { id: countMatch ? 'review-new-page' : 'preview-page', position: 1 }, remoriName, memory: null, media: [], chat: [], video: null, quote: null } satisfies OwnerPage);
    throw new Error(`見本にない通信: ${path}`);
  } });
  return { home, status, api, control };
}

export function UxReview({ mode }: { mode: string }) {
  const server = useMemo(() => fixture(mode), [mode]);
  const [tab, setTab] = useState<TabKey>(mode === 'map' ? 'map' : mode === 'me' ? 'me' : ['now', 'locked', 'locked-empty'].includes(mode) ? 'remori' : 'books');
  const [done, setDone] = useState(false);
  const [home, setHome] = useState(server.home);
  let content;
  if (mode === 'intro') content = done ? <SignIn preview /> : <Intro done={() => setDone(true)} />;
  else if (mode === 'first') content = <FirstSteps status={server.status} email="you@example.com" scan={() => {}} account={() => {}} />;
  else if (['duplicate-name', 'fresh-name', 'skipped-name', 'new-book'].includes(mode)) {
    content = <PageFlow pageId={mode === 'new-book' ? 'review-new-page' : 'preview-page'} userId="ux-review" api={server.api} email="you@example.com" home={() => {}} signOut={() => {}} />;
    if (mode === 'skipped-name') content = <SelfNameGate api={server.api} userId="ux-review" remoriName="リモリ" selfName={null} saved={() => {}}>{content}</SelfNameGate>;
  }
  else if (mode.startsWith('runtime-')) content = done ? <SignIn preview /> : <AppRuntime userId="ux-review" email="you@example.com" api={server.api} initialError={null}
    initialTarget={mode === 'runtime-home-error' || mode.startsWith('runtime-count-') ? { kind: 'remori', id: 'preview-remori' } : undefined} onTarget={() => {}} signOut={async () => { openGrantMemory.clear(); setDone(true); }}
    readTag={async signal => { await new Promise(resolve => setTimeout(resolve, 500)); return signal?.aborted ? null : server.control.target; }} />;
  else content = <TabShell tab={tab} select={setTab}>{tab === 'books' ? <BooksTab status={server.status} scan={() => {}} retry={() => {}} />
    : tab === 'map' ? <MapTab status={server.status} preview />
    : tab === 'me' ? <MeTab status={server.status} email="you@example.com" api={server.api} saved={() => {}} account={() => {}} go={setTab} />
    : mode.startsWith('locked') ? <RemoriLocked status={server.status} hasRemori={server.status.hasRemori} scan={() => {}} />
    : <Home data={home} retry={() => {}} lock={() => {}} carry={async (id, choice) => { setHome(value => ({ ...value, ...applyCarry(value, id, choice) })); return true; }} answerChange={async (key, reaction) => { setHome(value => ({ ...value, ...applyChangeReaction(value, key, reaction) })); return true; }} />}</TabShell>;
  return <SafeAreaInsetsContext.Provider value={{ top: 44, bottom: 34, left: 0, right: 0 }}>{content}</SafeAreaInsetsContext.Provider>;
}
