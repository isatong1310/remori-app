import { useCallback, useEffect, useMemo, useState } from 'react';
import { Asset } from 'expo-asset';
import { AppRuntime } from './app-entry';
import { KizukiTalk } from './kizuki-talk';
import { createApi, type CallApi } from '../lib/api';
import { homeCache } from '../lib/home-cache';
import { openGrantMemory } from '../lib/open-grant';
import type { HomeData } from '../lib/home';
import type { TalkItem } from '../lib/talk';

const userId = '1031-review';
const proof = () => openGrantMemory.read(userId)?.token;
const noop = () => {};
// 実画面と実際の再マウントを使う。データ・認証・NFC・AIはすべて架空。
export function ReflectMainReview({ mode }: { mode: string }) {
  const [ready, setReady] = useState(false), [visit, setVisit] = useState(0), [talking, setTalking] = useState(false);
  const leave = useCallback(() => setTalking(false), []);
  const fixture = useMemo(() => makeFixture(mode), [mode]);
  useEffect(() => {
    homeCache.clear(); openGrantMemory.accept({ token: 'review-only', expiresAt: new Date(Date.now() + 1800_000).toISOString() }, userId);
    const controls = { requests: fixture.requests, remount: () => setVisit(value => value + 1), delay: fixture.delay, release: fixture.release, expire: () => openGrantMemory.clear() };
    Object.assign(globalThis, { reflectMainReview: controls });
    const timer = setTimeout(() => setReady(true), 0);
    return () => { clearTimeout(timer); homeCache.clear(); openGrantMemory.clear(); Object.assign(globalThis, { reflectMainReview: undefined }); };
  }, [fixture]);
  if (!ready) return null;
  return talking ? <KizukiTalk api={fixture.talkApi} readProof={proof} home={leave} blocked={leave}/> : <AppRuntime key={visit} initialTab="remori" userId={userId} email="review@example.test" api={fixture.api} signOut={async () => {}} onTarget={noop} initialError={null} onTalk={() => setTalking(true)} mapPreview/>;
}
function makeFixture(mode: string) {
  const count = Number(mode.split('-')[0]);
  const photos = [require('../../assets/review/landscape-1.webp'), require('../../assets/review/landscape-2.webp'), require('../../assets/review/landscape-3.webp')].map(source => Asset.fromModule(source).uri);
  const trips = Array.from({ length: count }, (_, index) => ({ id: `trip-${index}`, title: ['川井キャンプ場の旅', '川井キャンプ場の旅', '海まで、寄り道', '高原を歩いた日', '小さな港へ', '秋の山の旅'][index], date: `2026-${String(index + 5).padStart(2, '0')}-12`, heavy: false, label: null, valued: '人', change: null, photo: photos[index % 3] }));
  const books = count ? [{ id: 'book', volume: 1, pages: trips.map((trip, index) => ({ id: `index-${index}`, position: index + 1, title: trip.title, status: 'served', photo: trip.photo, startDate: trip.date, endDate: trip.date, placeName: ['奥多摩', '奥多摩', '鎌倉', '高原', '港', '山'][index], lat: 35.8 - index * .1, lng: 139.1 + index * .1 })) }] : [];
  const home: HomeData = { bookCount: books.length, books, remoriName: 'リモリ', selfName: 'はる', reflection: { tendencies: [], changes: [], trips: [] }, kizuki: {
    baseline: null, talk: { state: count ? 'ready' : 'none' }, questions: [], changes: [], thread: trips,
    connections: mode.endsWith('none') ? [] : trips.slice(1).map((trip, index) => ({ id: `link-${index}`, from: trips[index].id, to: trip.id, text: ['同じ景色でも、だれと過ごすかを大切にしているのかも。', '予定を決めるより、その場で選ぶ時間が増えてきたのかも。'][index % 2], confirmed: index % 2 === 0, corrected: index === 2 })),
    insight: count ? { id: 'finding', createdAt: '2026-10-31', metaphor: '', meaning: count === 1 ? '景色だけでなく、隣にいる人との時間を大切にしているのかも。' : '旅を重ねるなかで、隣にいる人に合わせて過ごす時間が増えてきたのかも。', change: count > 1 ? '前は予定を決めていたけれど、最近は相手と相談しているのかも。' : '', trips: trips.slice(-2).map(trip => trip.title), question: '決めておく時間と、その場で選ぶ時間。どちらを大切にしたい？', carried: 'keep', reaction: 'yes', format: 'finding' } : null,
  } };
  const requests: string[] = [];
  let delayed = mode.endsWith('loading'), waiting: (() => void)[] = [];
  const api = (async (path, options = {}) => {
    requests.push(path);
    if (delayed) await new Promise<void>(resolve => waiting.push(resolve));
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (path === '/api/owner/status') return { ...home, hasRemori: true };
    if (path === '/api/home') return home;
    throw Error(`見本にない通信：${path}`);
  }) as CallApi;
  let items: TalkItem[] = [{ kind: 'remori', text: count === 1 ? 'まだ旅が1つだから、この旅から始めるね。きみが大切にしたことを、いっしょに見てみよう。話してもいい？' : 'これまでの旅を、いっしょに見てみよう。きみが大切にしてきたことから、話してもいい？' }];
  let phase = 'invite';
  const talkApi = createApi({ auth: { getSession: async () => ({ access_token: 'review-only', expires_at: 9999999999, user: { id: userId } }), refreshSession: async () => null, unauthorized: async () => {} }, fetcher: async (_url, init) => {
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    if (!body) return Response.json({ state: 'active', talkId: 'review-talk', phase, items });
    const me: TalkItem = { kind: 'me', text: body.kind === 'accept' ? 'いいよ' : body.text };
    const reply: TalkItem = { kind: 'remori', text: body.kind === 'accept' ? '同じ場所へ、何度も出かける人がいたら、何を大切にしていると思う？' : '好きなのに離れていると、馴染めていないように感じるんだね。旅の中では、どうだった？' };
    items = [...items, me, reply]; phase = 'bridge';
    return new Response(JSON.stringify({ t: 'text', v: reply.text }) + '\n' + JSON.stringify({ t: 'step', phase }) + '\n{"t":"done"}\n', { headers: { 'content-type': 'application/x-ndjson' } });
  } });
  return { api, talkApi, requests, delay: () => { delayed = true; }, release: () => { delayed = false; waiting.forEach(resolve => resolve()); waiting = []; } };
}
