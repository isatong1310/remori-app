import { useMemo, useRef, useState } from 'react';
import { Asset } from 'expo-asset';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { ReviewTextScale } from '../../src/lib/text-layout';
import { createApi, type CallApi } from '../../src/lib/api';
import type { ChatItem } from '../../src/lib/chat';
import type { Media, Memory } from '../../src/lib/page';
import type { ReviewWords, WordReview } from '../../src/lib/word-review';
import { Conversation } from '../../src/features/conversation';
import { ReviewMovieWords } from '../../src/features/word-review';
import { BindTrip, VideoMaking } from '../../src/features/bind-trip';
import { Button, Screen } from '../../src/components/journey-ui';

const memory: Memory = { title: '海への寄り道', start_date: '2026-11-01', end_date: '2026-11-01', companions: 'solo', companions_note: null, place_name: '架空の港町', place_lat: null, place_lng: null, mode: 'short', status: 'cooking' };
const initialItems: ChatItem[] = [{ kind: 'memoreat', text: '[[photo:1]]坂道の先に、青い海が見えるね。この景色を見たとき、どんな気持ちだった？' }];
const initialWords: WordReview = { version: 1, state: 'pending', quote: '急がず歩けて、ほっとした。', keep_quote: '自分の歩幅で歩けたことを、覚えていたい。', original: { quote: '急がず歩けて、ほっとした。', keep_quote: '自分の歩幅で歩けたことを、覚えていたい。' }, candidates: [], edited: false,
  speech: [{ id: 'voice-1', mediaId: 'video-1', from: 0.5, to: 1.5, text: '', confirmed: false }, { id: 'voice-2', mediaId: 'video-1', from: 2, to: 2.5, text: '', confirmed: false }] };

// 架空の会話・描画用の風景・テスト信号の動画だけを使う。認証も外部APIも呼ばない。
// 完成応答だけを差し替え、実際の会話・言葉確認・完成画面のつながりを見る。
export function ThreeArrowsReview() {
  const q = useLocalSearchParams<{ scale?: string; top?: string; bottom?: string }>();
  const [screen, setScreen] = useState('talk');
  const saved = useRef(initialWords), orders = useRef(0), reaction = useRef('');
  const media = useMemo<Media[]>(() => [
    { id: 'photo-1', kind: 'photo', url: Asset.fromModule(require('../../assets/review/landscape-1.webp')).uri, takenAt: null, durationSec: null },
    { id: 'video-1', kind: 'video', url: Asset.fromModule(require('./pattern.mp4')).uri, takenAt: null, durationSec: 3 },
  ], []);
  const chatApi = useMemo(() => createApi({ base: 'https://fictional.invalid', auth: { getSession: async () => ({ access_token: 'fixture-not-a-key', expires_at: Date.now() / 1000 + 3600, user: { id: 'fictional' } }), refreshSession: async () => null, unauthorized: async () => {} }, fetcher: (async (_input, init) => {
    const request = JSON.parse(String(init?.body));
    const events = request.kind === 'reaction'
      ? [{ t: 'text', v: '自分の歩幅で歩けたことが、大切だったんだね。教えてくれて、ありがとう。' }, { t: 'finished' }]
      : [{ t: 'text', v: 'きみって、もしかして…' }, { t: 'insight', id: 'fictional-insight', label: '予定のない時間に、ほっとするのかも。', sentence: '急がず歩けてうれしかった、という話から、そう思ったよ。' }];
    if (request.kind === 'reaction') reaction.current = request.words ?? '';
    return new Response([...events, { t: 'done' }].map(event => JSON.stringify(event)).join('\n') + '\n', { headers: { 'Content-Type': 'application/x-ndjson' } });
  }) as typeof fetch }), []);
  const wordApi = useMemo(() => (async (_path, options) => {
    const words = options?.body as ReviewWords;
    saved.current = { ...saved.current, quote: words.quote, keep_quote: words.keep_quote,
      speech: saved.current.speech?.map(item => ({ ...item, ...words.speech?.find(value => value.id === item.id) })),
      state: options?.method === 'POST' ? 'confirmed' : 'pending' };
    if (options?.method === 'POST') orders.current++;
    (globalThis as unknown as { __threeArrows: unknown }).__threeArrows = { orders: orders.current, words: saved.current, reaction: reaction.current };
    return { ok: true };
  }) as CallApi, []);
  async function finishWords() {
    setScreen('making');
    await new Promise(resolve => setTimeout(resolve, 800));
    setScreen('ready');
  }
  return <SafeAreaInsetsContext.Provider value={{ top: Number(q.top ?? 20), bottom: Number(q.bottom ?? 0), left: 0, right: 0 }}><ReviewTextScale.Provider value={Number(q.scale ?? 1)}>
    {screen === 'talk' ? <Conversation api={chatApi} pageId="three-arrows-fictional" memory={memory} media={media} initialItems={initialItems} name="リモリ" finished={async () => setScreen('words')} />
      : screen === 'words' ? <ReviewMovieWords api={wordApi} pageId="three-arrows-fictional" initial={saved.current} media={media} done={finishWords} close={() => setScreen('home')} />
      : screen === 'making' ? <VideoMaking memory={{ ...memory, status: 'simmering' }} failed={false} refresh={async () => {}} video={{ status: 'rendering', progress: 0.5 }} />
      : screen === 'ready' ? <BindTrip api={wordApi} pageId="three-arrows-fictional" pageLabel="01ページ" memory={{ ...memory, status: 'simmering' }} media={media} video={{ status: 'done', url: media[1].url }} refresh={async () => {}} />
      : <Screen title="ホーム・本棚"><Button onPress={() => setScreen('words')}>この思い出をつづける</Button></Screen>}
  </ReviewTextScale.Provider></SafeAreaInsetsContext.Provider>;
}
