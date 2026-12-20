import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Asset } from 'expo-asset';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ReviewTextScale } from '../../src/lib/text-layout';
import { BookshelfNavigation } from '../../src/lib/bookshelf-navigation';
import { ApiError, createApi, type CallApi } from '../../src/lib/api';
import { emptyDraft } from '../../src/lib/collection';
import type { Media, Memory, OwnerPage, TripSummary } from '../../src/lib/page';
import type { ChatItem } from '../../src/lib/chat';
import type { WordReview, ReviewWords } from '../../src/lib/word-review';
import type { HomeData } from '../../src/lib/home';
import type { OwnerStatus } from '../../src/lib/status';
import { RegisterTrip } from '../../src/features/register-trip';
import { CollectMedia } from '../../src/features/collect-media';
import { Conversation } from '../../src/features/conversation';
import { ReviewMovieWords } from '../../src/features/word-review';
import { BindTrip, VideoMaking } from '../../src/features/bind-trip';
import { MeetAgain } from '../../src/features/meet-again';
import { BooksTab } from '../../src/features/books-tab';
import { Home } from '../../src/features/home';
import { TalkHome } from '../../src/features/talk-home';
import { MapTab } from '../../src/features/map-tab';
import { MeTab } from '../../src/features/me-tab';
import { FirstSteps, RemoriLocked, TabShell, type TabKey } from '../../src/features/main-tabs';
import { Intro } from '../../src/features/intro';
import { SignIn } from '../../src/features/sign-in';
import { LoginReview } from '../../src/features/login-review';
import { BaselineIntro } from '../../src/features/baseline-intro';
import { TouchRemori } from '../../src/features/touch-remori';
import { AccountReview } from '../../src/features/account-review';
import { ScanView, ConfirmView, AccessView } from '../../src/features/registration-views';
import { RelinkIntro, RelinkList, RelinkScan, RelinkConfirm, RelinkDone } from '../../src/features/relink-views';
import { SelfName } from '../../src/features/self-name';
import { NameRemori } from '../../src/features/page-flow';
import { KizukiTalk } from '../../src/features/kizuki-talk';
import { NotificationSettings } from '../../src/components/notification-settings';
import { PushRegistration } from '../../src/lib/push-registration';
import { Screen } from '../../src/components/journey-ui';

// すべて実アプリの部品。境界のデータ・API・認証だけが架空で、外部には送らない。
const noop = () => {};
const memory: Memory = { title: '色を並べた午後', start_date: '2026-11-01', end_date: '2026-11-01', companions: 'solo', companions_note: null, place_name: '家の机', place_lat: null, place_lng: null, mode: 'short', status: 'cooking' };
const quote = '赤い丸を並べるのが楽しかった。', keep = '自分で色を選べたことを覚えていたい。';
const insight: Extract<ChatItem, { kind: 'insight' }> = { kind: 'insight', id: 'turnaround-insight', label: '色を選ぶ時間を、大切にしたのかも。', sentence: '「赤い丸を並べるのが楽しかった」と話してくれたから、そう思ったよ。', reaction: null };
const summary: TripSummary = { peakMediaId: 'p1', peakWords: quote, self: { label: insight.label, reaction: 'yes', words: '' }, keep };
const initialWords: WordReview = { version: 1, state: 'pending', quote, keep_quote: keep, original: { quote, keep_quote: keep }, candidates: ['緑の帯も気に入った。', '机に並べて見ていた。'], edited: false, insight: { label: insight.label, sentence: insight.sentence } };

function makeMedia(): Media[] {
  return [1, 2, 3].map((n, i) => ({ id: `p${n}`, kind: 'photo', url: Asset.fromModule([require('./assets/shape-1.png'), require('./assets/shape-2.png'), require('./assets/shape-3.png')][i]).uri, takenAt: `2026-11-01T0${i + 1}:00:00Z`, durationSec: null }));
}
function threadItems(scene: string): ChatItem[] {
  const reaction = scene.endsWith('-confirmed') ? 'yes' : scene.endsWith('-no') ? 'no' : scene.endsWith('-partly') ? 'partly' : null;
  return [
    { kind: 'me', text: '[[photo:1]]' }, { kind: 'memoreat', text: 'この場面のこと、聞かせてくれる？' },
    { kind: 'me', text: quote }, { kind: 'memoreat', text: 'どんなところを、残しておきたい？' },
    { kind: 'me', text: keep }, { ...insight, reaction },
    ...(reaction ? [{ kind: 'me' as const, text: reaction === 'yes' ? '合ってる' : reaction === 'no' ? '違う\n色を選ぶより、丸が並んだ形が面白かった。' : 'ちょっと違う\n選ぶ時間より、丸が並んだ形を覚えていたい。' }, { kind: 'memoreat' as const, text: '教えてくれて、ありがとう。' }] : []),
  ];
}
function homeData(media: Media[]): HomeData {
  return { bookCount: 1, remoriName: 'リモリ', selfName: 'はる', books: [{ id: 'fixture', volume: 1, pages: media.map((file, i) => ({ id: `page-${i}`, position: i + 1, title: ['色を並べた午後', '緑の帯を作った日', '丸を三つ並べた日'][i], startDate: '2026-11-01', endDate: '2026-11-01', placeName: '家の机', lat: null, lng: null, status: 'served', photo: file.url })) }], reflection: { tendencies: [], changes: [], trips: [] }, kizuki: { talk: { state: 'ready' }, questions: [], changes: [], insight: { id: 'now-fixture', createdAt: '2026-11-02', metaphor: '', meaning: '色を選ぶ時間を、大切にしているのかも。', change: '', question: '次は、どの色を残しておきたい？', trips: ['色を並べた午後'], reaction: null, carried: null, format: 'finding' }, thread: media.map((file, i) => ({ id: `page-${i}`, title: ['色を並べた午後', '緑の帯を作った日', '丸を三つ並べた日'][i], date: '2026-11-01', heavy: false, label: null, valued: '色', change: null, photo: file.url })), connections: [{ id: 'connection', from: 'page-0', to: 'page-1', text: '自分で色を選ぶことを、大切にしたのかも。', confirmed: true }] } };
}

export function TurnaroundReview() {
  const q = useLocalSearchParams<{ scene?: string; scale?: string; top?: string; bottom?: string; device?: string }>();
  const insets = useSafeAreaInsets();
  return <SafeAreaInsetsContext.Provider value={Platform.OS === 'web' ? { top: Number(q.top ?? 20), bottom: Number(q.bottom ?? 0), left: 0, right: 0 } : insets}><ReviewTextScale.Provider value={Number(q.scale ?? 1)}><Examples key={q.scene} scene={q.scene ?? 'home'} android={q.device === 'android' || Platform.OS === 'android'} /></ReviewTextScale.Provider></SafeAreaInsetsContext.Provider>;
}
function Examples({ scene: initialScene, android }: { scene: string; android: boolean }) {
  const [scene, setStage] = useState(initialScene);
  const media = useMemo(makeMedia, []), video = Asset.fromModule(require('./assets/pattern-1.mp4')).uri;
  const [home, setHome] = useState(() => homeData(media));
  const [closed, setClosed] = useState(false);
  const [tab, setTab] = useState<TabKey>(scene.startsWith('reflection') ? 'remori' : scene === 'map' ? 'map' : scene === 'settings' ? 'me' : scene.startsWith('book') ? 'books' : 'home');
  const acceptedRefreshes = useRef(0);
  const writes = useRef<unknown[]>([]), orders = useRef(0), savedWords = useRef<WordReview>(initialScene === 'words-speech' ? { ...initialWords, speech: [{ id: 'voice-fixture', mediaId: 'v1', from: .5, to: 1.5, text: '', confirmed: false }] } : initialWords);
  useEffect(() => { Object.assign(globalThis, { turnaroundReview: { writes: writes.current, orders: orders.current } }); }, []);
  const api = useMemo(() => (async (path, options = {}) => {
    if (path.endsWith('/words')) {
      if (initialScene === 'words-first-accepted' && options.method === 'POST') {
        orders.current++;
        Object.assign(globalThis, { turnaroundReview: { writes: writes.current, orders: orders.current } });
        throw new ApiError('先に届いた内容で、動画をつくっているよ。', 409, 'ALREADY_CONFIRMED');
      }
      const body = options.body as ReviewWords;
      savedWords.current = { ...savedWords.current, quote: body.quote, keep_quote: body.keep_quote, preferences: body.preferences, state: options.method === 'POST' ? 'confirmed' : 'pending' };
      if (options.method === 'POST') orders.current++;
      writes.current.push({ method: options.method, ...body });
      Object.assign(globalThis, { turnaroundReview: { writes: writes.current, orders: orders.current } });
      return { ok: true };
    }
    if (path.endsWith('/bind')) return { count: 1, firstTime: true, trips: [] };
    if (path.endsWith('/revisit')) return { ok: true, revisit: { answer: String((options.body as { answer?: string })?.answer ?? ''), created_at: '2026-11-02T00:00:00Z' } };
    if (path === '/api/geocode') return { results: [] };
    if (path.endsWith('/questions')) return { questions: [] };
    return { ok: true };
  }) as CallApi, [initialScene]);
  const chatApi = useMemo(() => createApi({ base: 'https://fictional.invalid', auth: { getSession: async () => ({ access_token: 'fixture-only', expires_at: Date.now() / 1000 + 3600, user: { id: 'turnaround' } }), refreshSession: async () => null, unauthorized: async () => {} }, fetcher: async (_input, options) => {
    if (scene === 'talk-preparing' || scene === 'talk-waiting') return new Promise((_resolve, reject) => options?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true }));
    const request = JSON.parse(String(options?.body ?? '{}'));
    const events = request.kind === 'reaction' ? [{ t: 'text', v: '教えてくれて、ありがとう。' }, { t: 'finished' }]
      : [{ t: 'text', v: '「赤い丸を並べるのが楽しかった」んだね。' }, { t: 'insight', ...insight }];
    return new Response([...events, { t: 'done' }].map(event => JSON.stringify(event)).join('\n') + '\n', { headers: { 'Content-Type': 'application/x-ndjson' } });
  } }), [scene]);
  const device = useMemo(() => { let loads = 0; return { load: async () => { if (scene === 'media-loading') return new Promise<ReturnType<typeof emptyDraft>>(() => {}); if (scene === 'media-failed' && loads++ === 0) throw new Error('fixture-only local read failure'); return emptyDraft(); }, save: async () => {}, pick: async () => ({ items: [], messages: [] }), put: async () => {}, discard: async () => {} }; }, [scene]);
  const status: OwnerStatus = { ...home, selfName: home.selfName ?? null, hasRemori: true };
  const view: OwnerPage = { state: 'owner', page: { id: 'turnaround', position: 1 }, memory: { ...memory, status: 'served' }, media, remoriName: 'リモリ', chat: [{ kind: 'me', text: quote }, { ...insight, reaction: 'yes' }], video: { status: 'done', url: video }, quote, summary, revisit: scene === 'revisit-saved' ? { answer: '今も、色を選ぶ時間が好き。', created_at: '2026-11-02T00:00:00Z' } : null };
  const shelf = () => { setClosed(true); setTab('books'); };
  let content;
  if (closed) content = <TabShell tab={tab} select={setTab}><BooksTab status={status} scan={noop} retry={noop} open={noop}/></TabShell>;
  else if (scene.startsWith('intro')) content = <Intro done={noop}/>;
  else if (scene.startsWith('login-')) content = <LoginReview scenario={`${scene === 'login-loading' ? 'slow' : 'retry'}-existing-${android ? 'android' : 'ios'}`}/>;
  else if (scene === 'auth-touch') content = <SignIn preview initialStep="touch" platform={android ? 'android' : 'ios'}/>;
  else if (['hello', 'email', 'code', 'password', 'setup', 'recover'].includes(scene)) content = <SignIn preview initialStep={scene as 'hello' | 'email' | 'code' | 'password' | 'setup' | 'recover'}/>;
  else if (scene === 'first') content = <FirstSteps status={{ bookCount: 0, books: [], hasRemori: false, selfName: null, remoriName: null }} email="review@example.test" scan={noop} account={noop}/>;
  else if (scene === 'scan') content = <ScanView cancel={noop} platform={android ? 'android' : 'ios'}/>;
  else if (scene === 'remori-confirm') content = <ConfirmView target={{ kind: 'remori', id: 'fixture' }} email="review@example.test" confirm={noop} back={noop}/>;
  else if (scene.startsWith('access-')) content = <AccessView kind={scene === 'access-other' ? 'other-owner' : 'missing'} subject="remori" email="review@example.test" back={noop} signOut={noop}/>;
  else if (scene === 'self-name') content = <SelfName api={api} done={async () => {}}/>;
  else if (scene === 'remori-name') content = <NameRemori api={api} done={async () => {}}/>;
  else if (scene.startsWith('baseline')) content = <BaselineIntro save={async () => {}} next={async () => {}}/>;
  else if (scene.startsWith('register-')) content = <RegisterTrip api={api} pageId="new" pageLabel="思い出を残す" initial={memory} initialStep={['date', 'companions', 'place', 'name', 'confirm'].indexOf(scene.slice(9))} preview done={async () => setStage('media-selected')} cancel={noop}/>;
  else if (scene.startsWith('notification-')) content = <NotificationExample state={scene.slice(13)} api={api}/>;
  else if (['bookshelf-empty', 'bookshelf-loading', 'bookshelf-error'].includes(scene)) content = <TabShell tab="books" select={setTab}><BooksTab status={scene === 'bookshelf-empty' ? { ...status, books: [], bookCount: 0 } : null} error={scene === 'bookshelf-error' ? '本棚を読み込めなかったよ。' : null} scan={noop} retry={noop} open={noop}/></TabShell>;
  else if (scene.startsWith('media')) content = <CollectMedia api={api} userId="turnaround" pageId="turnaround" memory={memory} media={scene === 'media-empty' ? [] : media} device={device} edit={noop} refresh={async () => {}}/>;
  else if (scene === 'touch') content = <TouchRemori api={api} userId="turnaround" done={async () => {}} back={noop} readTag={async () => null}/>;
  else if (scene.startsWith('talk') || scene.startsWith('insight')) {
    const items: ChatItem[] = scene.startsWith('talk-thread') ? threadItems(scene) : scene === 'talk-preparing' ? [] : scene.startsWith('insight') ? [{ kind: 'me', text: quote }, insight] : [{ kind: 'me', text: quote }, { kind: 'memoreat', text: `[[photo:1]]「${quote}」んだね。${scene === 'talk-pick' ? '残したい1枚はどれかな？[[pick]]' : 'どの色を選ぶのが楽しかった？'}` }];
    content = <Conversation api={chatApi} pageId={`turnaround-${scene}`} memory={memory} media={media} name="リモリ" initialItems={items} finished={async () => setStage('words')}/>;
  } else if (scene.startsWith('words')) content = <ReviewMovieWords api={api} pageId={`turnaround-${scene}`} initial={savedWords.current} media={[...media, { id: 'v1', kind: 'video', url: video, takenAt: null, durationSec: 6 }]} done={async () => { if (initialScene === 'words-accepted-failed' && acceptedRefreshes.current++ === 0) throw new Error('fixture-only refresh failure'); setStage('video-making'); }} close={shelf}/>;
  else if (scene === 'video-making' || scene === 'video-failed') content = <VideoMaking memory={memory} failed={scene === 'video-failed'} video={{ status: scene === 'video-failed' ? 'failed' : 'rendering', progress: .42 }} summary={summary} media={media} pageLabel="01ページ" refresh={async () => {}} retry={async () => {}}/>;
  else if (['video-ready', 'video-playback-failed', 'video-thread-partly', 'bind-confirm', 'bound', 'three', 'six'].includes(scene)) content = <BindTrip api={api} pageId="turnaround" memory={memory} media={media} pageLabel="01ページ" summary={scene === 'video-thread-partly' ? { ...summary, self: { ...summary.self!, reaction: 'partly', words: '選ぶ時間より、丸が並んだ形を覚えていたい。' } } : summary} insight={initialWords.insight} poster={media[0].url} video={{ status: 'done', url: scene === 'video-playback-failed' ? '/review-missing-video.mp4' : video }} refresh={async () => {}} initialStep={scene === 'bound' ? 'bound' : scene === 'three' ? 'three' : scene === 'six' ? 'complete' : 'ready'} initialResult={{ count: scene === 'six' ? 6 : 3, firstTime: true, trips: Array.from({ length: scene === 'six' ? 6 : 3 }, (_, i) => ({ pageId: `p${i}`, title: memory.title, placeName: '家の机', photo: media[i % 3].url })) }}/>;
  else if (scene.startsWith('revisit')) content = <MeetAgain api={api} view={view}/>;
  else if (scene.startsWith('account')) content = <AccountReview initial={scene}/>;
  else if (scene.startsWith('relink')) {
    const trip = { id: 'old-page', title: memory.title, startDate: memory.start_date, endDate: memory.end_date, placeName: memory.place_name, photo: media[0].url };
    content = scene === 'relink-intro' ? <RelinkIntro next={noop} back={noop}/> : scene === 'relink-list' ? <RelinkList trips={[trip]} completed={new Set()} choose={noop} back={noop}/> : scene === 'relink-scan' ? <RelinkScan cancel={noop} android={android}/> : scene === 'relink-confirm' ? <RelinkConfirm trip={trip} position={1} confirm={noop} cancel={noop} busy={false}/> : <RelinkDone result={{ ok: true, title: memory.title, position: 1 }} next={noop} home={noop}/>;
  } else if (scene.startsWith('kizuki')) content = <KizukiExample withThread={scene === 'kizuki-thread'}/>;
  else content = <TabShell tab={tab} select={setTab}>{tab === 'books' ? <BooksTab status={status} scan={noop} retry={noop} open={noop}/>
    : tab === 'map' ? <MapTab status={status} preview/>
    : tab === 'me' ? <MeTab status={status} email="review@example.test" api={api} saved={noop} account={noop} go={setTab}/>
    : tab === 'remori' ? scene === 'reflection-locked' ? <RemoriLocked status={status} hasRemori scan={noop}/>
      : <Home data={scene === 'reflection-empty' ? { ...home, books: [], bookCount: 0, kizuki: { ...home.kizuki!, insight: null, thread: [], connections: [], talk: { state: 'none' } } } : home} retry={noop} lock={noop} talk={noop} answerChange={async (_id, reaction, words) => { setHome(value => ({ ...value, kizuki: { ...value.kizuki!, insight: { ...value.kizuki!.insight!, reaction, ownWords: words ?? '' } } })); return true; }} carry={async (_id, choice) => { setHome(value => ({ ...value, kizuki: { ...value.kizuki!, insight: { ...value.kizuki!.insight!, carried: choice } } })); return true; }}/>
    : <TalkHome status={scene === 'home-continue' ? { ...status, books: home.books.map(book => ({ ...book, pages: book.pages.map((page, i) => ({ ...page, status: i === 0 ? 'cooking' : 'served' })) })) } : status} opened={scene !== 'home-locked'} register={noop} open={noop} scan={noop}/>}</TabShell>;
  return <BookshelfNavigation.Provider value={shelf}><View testID={Platform.OS === 'web' ? 'turnaround-screen' : `turnaround-screen-${scene}`} collapsable={false} style={{ flex: 1 }}>{content}</View></BookshelfNavigation.Provider>;
}
function KizukiExample({ withThread = false }: { withThread?: boolean }) {
  const api = useMemo(() => createApi({ base: 'https://fictional.invalid', auth: { getSession: async () => ({ access_token: 'fixture-only', expires_at: Date.now() / 1000 + 3600, user: { id: 'turnaround' } }), refreshSession: async () => null, unauthorized: async () => {} }, fetcher: async (_url, options) => !options?.body ? Response.json({ state: 'active', talkId: 'fixture', phase: withThread ? 'bridge' : 'invite', items: withThread ? [{ kind: 'remori', text: '話してもいい？' }, { kind: 'me', text: 'いいよ' }, { kind: 'remori', text: '自分で選んだときのこと、何か思い出した？' }, { kind: 'me', text: '丸を並べた形を、もう一度見たくなった。' }, { kind: 'remori', text: 'どんな並びだった？' }, { kind: 'me', text: '三つを、少しずつ離していた。' }] : [{ kind: 'remori', text: 'これまでの思い出を、いっしょに見てみよう。話してもいい？' }] }) : new Response('{"t":"text","v":"色を選ぶ時間のことを、話してくれたね。"}\n{"t":"step","phase":"bridge"}\n{"t":"done"}\n', { headers: { 'content-type': 'application/x-ndjson' } }) }), [withThread]);
  return <KizukiTalk api={api} readProof={() => 'fixture-only'} home={noop} blocked={noop}/>;
}

function NotificationExample({ state, api }: { state: string; api: CallApi }) {
  const registration = useMemo(() => {
    let choice = state === 'on' || state === 'blocked' ? 'yes' : state === 'off' ? 'no' : null;
    let loads = 0;
    const value = new PushRegistration({
      getItem: async () => { if (state === 'loading') return new Promise<string | null>(() => {}); if (state === 'error' && loads++ === 0) throw new Error('fixture-only settings read failure'); return choice; },
      setItem: async (_key, next) => { choice = next; }, removeItem: async () => { choice = null; },
    }, { platform: 'ios', permission: async () => state !== 'blocked', request: async () => true, token: async () => 'fixture-only', dismiss: async () => {} });
    value.setOwner('turnaround'); return value;
  }, [state]);
  return <Screen title="設定"><NotificationSettings userId="turnaround" api={api} registration={registration}/></Screen>;
}
