import { useEffect, useMemo, useRef, useState } from 'react';
import { router, useNavigation } from 'expo-router';
import { Asset } from 'expo-asset';
import { Conversation } from './conversation';
import { reviewChat, reviewInsight, reviewMemory } from './talk-review';
import { TalkHome } from './talk-home';
import { TabShell } from './main-tabs';
import { Screen, Text } from '../components/journey-ui';
import { createApi } from '../lib/api';
import type { ChatItem } from '../lib/chat';
import type { Media } from '../lib/page';
import { BookshelfNavigation } from '../lib/bookshelf-navigation';

// 開発Webの見本だけ。実API・認証・NFC・音声サービスには接続しない。
export function TalkNightReview({ mode }: { mode: string }) {
  const [open, setOpen] = useState(mode === 'route'), [done, setDone] = useState(false);
  const navigation = useNavigation();
  useEffect(() => {
    if (mode !== 'route') return;
    // native-stackの戻るアクションを、開発Webでも同じRouterへ渡して確かめる。
    const review = { back: () => navigation.goBack() };
    Object.assign(globalThis, { talkNightNavigationReview: review });
    return () => { Object.assign(globalThis, { talkNightNavigationReview: undefined }); };
  }, [mode, navigation]);
  const begin = () => { if (mode === 'navigation') router.push('/review?night=route'); else setOpen(true); };
  const finishAttempts = useRef(0);
  const media = useMemo<Media[]>(() => [require('../../assets/review/landscape-1.webp'), require('../../assets/review/landscape-2.webp'), require('../../assets/review/landscape-3.webp')].map((source, i) => ({ id: String(i), kind: 'photo', url: Asset.fromModule(source).uri, takenAt: null, durationSec: null })), []);
  const items = useMemo<ChatItem[]>(() => mode === 'preparing' ? [] : mode === 'photo' ? [{ kind: 'memoreat', text: '[[photo:1]]えらんだ写真のなかで、いちばん残しておきたい1枚はどれかな？[[pick]]' }] : mode.startsWith('finish') || mode === 'insight' ? [...reviewChat, reviewInsight] : [...reviewChat.slice(0, 2), { kind: 'memoreat', text: 'このときは、どんな気持ちだった？[[choices:ほっとした|うれしかった]]' }], [mode]);
  const api = useMemo(() => createApi({ base: 'https://mock.invalid', auth: { getSession: async () => ({ access_token: 'review-only', expires_at: 9999999999, user: { id: 'review-only' } }), refreshSession: async () => null, unauthorized: async () => {} }, fetcher: async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith('/view')) return Response.json({ state: 'owner', page: { id: 'night-preview', position: 1 }, remoriName: 'リモリ', memory: mode === 'finish-error' ? { ...reviewMemory, status: 'simmering' } : reviewMemory, media, chat: items });
    if (!path.endsWith('/chat')) { await new Promise(resolve => setTimeout(resolve, 1000)); return Response.json({ ok: true }); }
    if (mode === 'error') throw new TypeError('Mock offline');
    const request = JSON.parse(String(init?.body));
    const encoder = new TextEncoder();
    let timer: ReturnType<typeof setTimeout>, cancelled = false;
    return new Response(new ReadableStream({ start(controller) {
      const parts = request.kind === 'reaction' ? ['教えてくれて、', 'ありがとう。'] : ['ゆっくり、', '聞いているよ。', 'そのときのこと、', 'もう少し聞かせて。'];
      let at = 0;
      const next = () => {
        if (cancelled || init?.signal?.aborted) return;
        controller.enqueue(encoder.encode(JSON.stringify({ t: 'text', v: parts[at++] }) + '\n'));
        if (at < parts.length) timer = setTimeout(next, 700);
        else { if (request.kind === 'reaction') controller.enqueue(encoder.encode('{"t":"finished"}\n')); controller.enqueue(encoder.encode('{"t":"done"}\n')); controller.close(); }
      };
      timer = setTimeout(next, 450);
    }, cancel() { cancelled = true; clearTimeout(timer); } }), { headers: { 'content-type': 'application/x-ndjson' } });
  } }), [items, media, mode]);
  if (done) return <Screen title="動画をつくっているよ"><Text>教えてくれて、ありがとう。</Text></Screen>;
  return <BookshelfNavigation.Provider value={() => setOpen(false)}>{open ? <Conversation api={api} pageId="night-preview" memory={reviewMemory} media={media} initialItems={items} name="リモリ" onBack={() => setOpen(false)} finished={async () => {
    if (mode === 'finish-error' && finishAttempts.current++ === 0) throw new Error('いまは、確かめられなかったよ。もう一度試してね。');
    setDone(true);
  }}/> : <TabShell tab="home" select={() => {}}><TalkHome status={{ hasRemori: true, bookCount: 1, selfName: null, remoriName: 'リモリ', books: [{ id: 'review', volume: 1, pages: [{ id: 'night-preview', position: 1, title: reviewMemory.title, startDate: reviewMemory.start_date, endDate: reviewMemory.end_date, placeName: '鎌倉・由比ヶ浜', lat: null, lng: null, status: 'cooking', photo: media[0].url }] }] }} opened register={begin} open={begin} scan={() => {}}/></TabShell>}</BookshelfNavigation.Provider>;
}
