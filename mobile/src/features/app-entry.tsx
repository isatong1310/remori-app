import { LoadingGate, LoadingScreen } from '../components/loading';
import { feedback, useFeedbackEvent } from '../lib/feedback';
import { useCallback, useEffect, useRef, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { NewTrip } from './new-trip';
import { PageFlow } from './page-flow';
import { AppState, Platform } from 'react-native';
import { androidNavigation } from '../lib/android-navigation';
import { useAndroidLinkGuard } from '../lib/use-android-link-guard';
import { useAuth } from '../lib/auth';
import { ApiError, type CallApi } from '../lib/api';
import { scanTag } from '../lib/nfc';
import { openGrantMemory, type OpenGrant } from '../lib/open-grant';
import { registerTarget, registrationFailure } from '../lib/registration';
import { useAppApi } from '../lib/use-api';
import type { TagTarget } from '../lib/tag-url';
import { AccessView, ConfirmView, RegisteredView, ScanView } from './registration-views';
import { Home } from './home';
import { keepThreadPhotos, loadHome, type HomeData } from '../lib/home';
import { homeCache } from '../lib/home-cache';
import { updateBookTitle, withBookTitle, type RenameBook } from '../lib/book-title';
import { SignIn } from './sign-in';
import { SelfName } from './self-name';
import { applyBaseline, applyCarry, applyChangeReaction, carryInsight, confirmChange, retryFinding, sendBaseline, type CarryChoice } from '../lib/change-confirmation';
import type { BeforeAnswers } from '../lib/before-trip';
import type { ChangeReaction, FeedbackReason, Leaning, KizukiHome } from '../lib/talk';
import { loadStatus, type OwnerStatus } from '../lib/status';
import { selfNamePrompts } from '../lib/self-name-prompts';
import { FirstSteps, RemoriLocked, TabShell, type TabKey } from './main-tabs';
import { BooksTab } from './books-tab';
import { TalkHome } from './talk-home';
import { BookshelfNavigation } from '../lib/bookshelf-navigation';
import { MeTab } from './me-tab';
import { MapTab } from './map-tab';
import { Intro } from './intro';
import { introMemory, ownerEmailMemory } from '../lib/intro-memory';
import { Button, ErrorLine, Screen, TextButton } from '../components/journey-ui';

type Stage = 'new-trip' | 'home' | 'scanning' | 'checking' | 'confirm' | 'registered' | 'page' | 'other-owner' | 'missing';
export function AppEntry({ initialTarget, invalid = false, initialTab = 'home' }: { initialTarget?: TagTarget; invalid?: boolean; initialTab?: TabKey }) {
  const { session, ready, error } = useAuth();
  // 初回ログインまでは読み取った先を保ち、ログアウト・持ち主の変更では忘れる。
  const [pendingTarget, setPendingTarget] = useState(initialTarget);
  useAndroidLinkGuard(!session ? pendingTarget : undefined);
  const previousUser=useRef<string|undefined>(undefined);
  useEffect(()=>{
    if(previousUser.current&&previousUser.current!==session?.user.id)setPendingTarget(undefined);
    previousUser.current=session?.user.id;
  },[session?.user.id]);
  useEffect(()=>{
    if(session)return;
    // ログイン前に読み取った本も、アプリを閉じたら再スキャンする。
    const listener=AppState.addEventListener('change',state=>{
      // Googleの画面から戻ったときも、タッチした本を開く。通常の背景移動では今までどおり忘れる。
      if(state==='background' && !(Platform.OS === 'android' && androidNavigation.authenticating))setPendingTarget(undefined);
    });
    return()=>listener.remove();
  },[session]);
  // アプリを入れて最初の1回だけ、REMORIがどんなアプリで、どんな思いでいるのかを見せる（10/23 社長）
  const [introSeen, setIntroSeen] = useState<boolean | null>(null);
  useEffect(() => { let alive = true; void introMemory.seen().then((seen) => { if (alive) setIntroSeen(seen); }); return () => { alive = false; }; }, []);
  return <LoadingGate loading={!ready || introSeen === null} shape="home">{introSeen === false ? <Intro done={() => { setIntroSeen(true); void introMemory.markSeen(); }} /> : !session ? <SignIn initialStep="email" /> : <Runtime key={session.user.id} initialTab={initialTab} userId={session.user.id} email={session.user.email ?? ''} initialTarget={pendingTarget} onTarget={setPendingTarget} initialError={invalid ? 'REMORIの底にタッチしてね。' : error} />}</LoadingGate>;
}

// ログインのあと：名前（最初の1回）→ REMORIをつなぐ → ホームから旅を話す。
// 10/23 社長「最初どこをタップしたらいいのかがすごいわかりづらい」「一番最初の段階で名前を聞けばいい」
function Runtime({ userId, email, initialTarget, onTarget, initialError, initialTab }: { userId: string; email: string; initialTarget?: TagTarget; onTarget: (target: TagTarget | undefined) => void; initialError: string | null; initialTab: TabKey }) {
  const { signOut } = useAuth();
  const api = useAppApi();
  return <AppRuntime initialTab={initialTab} userId={userId} email={email} initialTarget={initialTarget} onTarget={onTarget} initialError={initialError} api={api} signOut={signOut} />;
}

// 通信と読み取りを境界で渡し、開発Webでも実際の画面遷移・取消・期限処理を検証する。
export function AppRuntime({ userId, email, initialTarget, onTarget, initialError, api, signOut, readTag = scanTag, initialTab = 'home', onTalk, mapPreview = false }: { userId: string; email: string; initialTarget?: TagTarget; onTarget: (target: TagTarget | undefined) => void; initialError: string | null; api: CallApi; signOut: () => Promise<void>; readTag?: typeof scanTag; initialTab?: TabKey; onTalk?: () => void; mapPreview?: boolean }) {
  const { bookId } = useLocalSearchParams<{ bookId?: string }>();
  useFeedbackEvent('scan', initialTarget?.id);
  const [target, setTarget] = useState(initialTarget);
  const [stage, setStage] = useState<Stage>(initialTarget ? initialTarget.kind === 'remori' ? 'checking' : 'page' : 'home');
  const [error, setError] = useState<string | null>(initialError);
  const [busy, setBusy] = useState(false);
  const [grant, setGrant] = useState(() => openGrantMemory.read(userId));
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [previousTab, setPreviousTab] = useState<TabKey>('home');
  const [status, setStatus] = useState<OwnerStatus | null>(() => homeCache.readStatus(userId));
  const [statusFailed, setStatusFailed] = useState(false);
  const [askName, setAskName] = useState<boolean | null>(null);
  const [homeData, setHomeData] = useState<HomeData | null>(() => homeCache.readHome(userId, openGrantMemory.read(userId)));
  const [homeLoading, setHomeLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const action = useRef<AbortController | null>(null);
  const changeRequest = useRef<AbortController | null>(null);
  useAndroidLinkGuard(stage === 'checking' || stage === 'confirm' ? target : undefined, stage === 'checking' || stage === 'scanning');

  // 旅から戻ったときも、登録後の目次を読み直す。
  useFocusEffect(useCallback(() => { setReload(value => value + 1); }, []));
  useEffect(() => { if (status) homeCache.writeStatus(userId, status); }, [status, userId]);
  useEffect(() => { homeCache.writeHome(userId, homeData, openGrantMemory.read(userId)); }, [homeData, userId]);

  useEffect(() => () => { action.current?.abort(); changeRequest.current?.abort(); }, []);
  useEffect(() => homeCache.subscribeTitles(userId, (id, title) => {
    setStatus(data => data ? withBookTitle(data, id, title) : data);
    setHomeData(data => data ? withBookTitle(data, id, title) : data);
  }), [userId]);
  useEffect(() => {
    const check = () => {
      if (!openGrantMemory.read(userId)) { changeRequest.current?.abort(); setGrant(null); setHomeData(null); }
    };
    const timer = setInterval(check, 1000);
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') { check(); setReload(value => value + 1); } });
    return () => { clearInterval(timer); listener.remove(); };
  }, [userId]);

  // 本の目次・名前・REMORIをつないだか（ぼくの底にタッチしなくても読める）
  useEffect(() => {
    if (stage !== 'home') return;
    const controller = new AbortController();
    const titleRevision = homeCache.titleRevision(userId);
    loadStatus(api, controller.signal).then((value) => {
      if (controller.signal.aborted) return;
      setStatus(homeCache.mergeTitles(userId, value, titleRevision)); setStatusFailed(false);
      // 本かREMORIがあるアカウントのメールを、この端末に覚えておく（ログインの画面で、ちがうメールに気づけるように）
      if (value.hasRemori || value.bookCount > 0) void ownerEmailMemory.remember(email);
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      setStatusFailed(true); setError(message(failure));
    });
    return () => controller.abort();
  }, [api, email, reload, stage, userId]);

  // 名前は、ログインして最初に1回だけ聞く（あとから「じぶん」で変えられる）
  const nameUnknown = status?.selfName === null;
  useEffect(() => {
    if (!nameUnknown || askName !== null) return;
    const controller = new AbortController();
    selfNamePrompts.claim(userId, null, controller.signal).then((show) => { if (!controller.signal.aborted) setAskName(show); }).catch(() => { if (!controller.signal.aborted) setAskName(false); });
    return () => controller.abort();
  }, [askName, nameUnknown, userId]);

  // 登録済みの本体なら直接開く。未登録の409だけ、所有権の確認へ進む。
  useEffect(() => {
    if (stage !== 'checking' || !target || target.kind !== 'remori') return;
    const controller = new AbortController();
    api<OpenGrant>(`/api/r/${target.id}/open`, { method: 'POST', body: {}, signal: controller.signal }).then((value) => {
      if (controller.signal.aborted) return;
      openGrantMemory.accept(value, userId); setGrant(openGrantMemory.read(userId)); setHomeData(null); setHomeLoading(true); setStage('home');
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 409) { setStage('confirm'); return; }
      const kind = registrationFailure(failure);
      setError(kind === 'error' ? message(failure) : null); setStage(kind === 'error' ? 'home' : kind);
    });
    return () => controller.abort();
  }, [api, stage, target, userId]);

  useEffect(() => {
    if (!grant || stage !== 'home') return;
    const controller = new AbortController();
    const current = openGrantMemory.read(userId);
    if (!current) return;
    const titleRevision = homeCache.titleRevision(userId);
    loadHome(api, current.token, controller.signal).then((value) => {
      if (!controller.signal.aborted && openGrantMemory.read(userId)?.token === current.token) { setHomeData(homeCache.mergeTitles(userId, value, titleRevision)); setHomeLoading(false); }
    }).catch((failure) => {
      if (controller.signal.aborted || openGrantMemory.read(userId)?.token !== current.token) return;
      if (failure instanceof ApiError && failure.status === 403) { openGrantMemory.clear(); setGrant(null); setHomeData(null); }
      setError(message(failure)); setHomeLoading(false);
    });
    return () => controller.abort();
  }, [api, grant, reload, stage, userId]);

  function home() {
    action.current?.abort(); action.current = null; setBusy(false); setError(null); setTarget(undefined); onTarget(undefined); setStage('home');
  }
  const renameBook: RenameBook = async (id, title) => {
    if (homeCache.titlePending(userId, id)) throw new ApiError('名前を変えているよ。', 409);
    const previous = status?.books.find(book => book.id === id);
    if (!previous) throw new ApiError('この本は見つからないよ', 404, 'MISSING');
    const finish = homeCache.beginBookTitle(userId, id, title);
    try {
      const accepted = await updateBookTitle(api, id, title);
      finish(accepted);
    } catch (failure) {
      finish(previous.title ?? null);
      throw failure;
    }
  };
  // ぼくの底にタッチしている間だけ送れる答え（気づき・いまのきみ）。409のあとはサーバーの最新のホームを使う
  async function withGrant(send: (proof: string, signal: AbortSignal, stale: () => void) => Promise<{ accepted: true; kizuki?:KizukiHome } | { accepted: false; home: HomeData }>, apply: (data: HomeData) => HomeData) {
    if (changeRequest.current) return false;
    const current=openGrantMemory.read(userId);
    if (!current) { setGrant(null); setHomeData(null); return false; }
    const controller=new AbortController(); changeRequest.current=controller;
    const titleRevision = homeCache.titleRevision(userId);
    let stale=false;
    try {
      const result=await send(current.token,controller.signal,()=>{ stale=true; setHomeData(null); setHomeLoading(true); });
      if (controller.signal.aborted || openGrantMemory.read(userId)?.token!==current.token) return false;
      if (result.accepted) setHomeData(data=>data?{...apply(data),...(result.kizuki?{kizuki:keepThreadPhotos(data.kizuki,result.kizuki)}:{})}:data);
      else { setHomeData(homeCache.mergeTitles(userId, result.home, titleRevision)); setHomeLoading(false); }
      return result.accepted;
    } catch (failure) {
      if (controller.signal.aborted || openGrantMemory.read(userId)?.token!==current.token) return false;
      if (failure instanceof ApiError && failure.status===403) { openGrantMemory.clear(); setGrant(null); setHomeData(null); setError(message(failure)); }
      if (stale) { setHomeLoading(false); setError(message(failure)); }
      throw failure;
    } finally { if (changeRequest.current===controller) changeRequest.current=null; }
  }
  const answerChange = (key: string, reaction: ChangeReaction, words?: string, reason?: FeedbackReason) => withGrant((proof, signal, stale) => confirmChange(api, proof, key, reaction, signal, stale, words, reason), data => applyChangeReaction(data, key, reaction, words, reason));
  const carry = (id: string, choice: CarryChoice, initialLeaning?: Leaning) => withGrant((proof, signal, stale) => carryInsight(api, proof, id, choice, signal, stale, initialLeaning), data => applyCarry(data, id, choice, initialLeaning));
  const retryInsight = () => withGrant((proof,signal)=>retryFinding(api,proof,signal),data=>data);
  const saveBefore = (answers: BeforeAnswers) => withGrant((proof, signal, stale) => sendBaseline(api, proof, answers, signal, stale), data => applyBaseline(data, answers));
  async function scan() {
    if (action.current) return;
    const controller = new AbortController(); action.current = controller; setError(null); setStage('scanning');
    try {
      const result = await readTag(controller.signal);
      if (controller.signal.aborted) return;
      if (!result) { setStage('home'); return; }
      feedback('scan');
      if (result.kind !== 'remori') { setError('REMORIの底に、スマホをかざしてね。'); setStage('home'); return; }
      setTarget(result); onTarget(result); setStage('checking');
    } catch (failure) {
      if (!controller.signal.aborted) { setError(message(failure)); setStage('home'); }
    } finally { if (action.current === controller) action.current = null; }
  }
  async function confirm() {
    if (!target || action.current) return;
    const controller = new AbortController(); action.current = controller; setBusy(true); setError(null);
    try {
      const value = await registerTarget(api, target, controller.signal);
      if (controller.signal.aborted) return;
      if (value) {
        openGrantMemory.accept(value, userId); setGrant(openGrantMemory.read(userId)); setHomeData(null); setHomeLoading(true); setStage('home');
      } else setStage('registered');
    } catch (failure) {
      if (controller.signal.aborted) return;
      const kind = registrationFailure(failure);
      if (kind !== 'error') setStage(kind);
      else setError(message(failure));
    } finally { if (action.current === controller) { action.current = null; setBusy(false); } }
  }
  const closePage=useCallback(()=>{setTarget(undefined);onTarget(undefined);setGrant(openGrantMemory.read(userId));setReload(value => value + 1);setStage('home');},[onTarget,userId]);
  function logout() { home(); void signOut().catch(() => setError('ログインを切り替えられなかったよ。もう一度、試してみよう。')); }
  const retry = () => { setError(null); setStatusFailed(false); setHomeLoading(true); setReload((value) => value + 1); };
  const savedName = (name: string) => { setStatus(value => value ? { ...value, selfName: name } : value); setHomeData(data => data ? { ...data, selfName: name } : data); };
  const showBooks = () => { home(); setTab('books'); setReload(value => value + 1); };
  if (stage === 'new-trip') return <BookshelfNavigation.Provider value={showBooks}><NewTrip userId={userId} api={api} cancel={home} done={id => { setTarget({ kind: 'page', id }); setStage('page'); }} /></BookshelfNavigation.Provider>;
  if (stage === 'page' && target) return <BookshelfNavigation.Provider value={showBooks}><PageFlow readTag={readTag} close={closePage} userId={userId} key={target.id} pageId={target.id} api={api} email={email} home={() => router.replace('/')} signOut={logout} /></BookshelfNavigation.Provider>;
  if (stage === 'scanning') return <ScanView cancel={home} />;
  if (stage === 'checking') return <LoadingScreen shape="home" />;
  if (stage === 'confirm' && target) return <ConfirmView target={target} email={email} confirm={() => void confirm()} back={home} busy={busy} error={error} />;
  if ((stage === 'missing' || stage === 'other-owner') && target) return <AccessView kind={stage} subject={target.kind} back={home} signOut={logout} email={email} />;
  if (stage === 'registered') return <RegisteredView home={home} />;
  if (!status && bookId) return <TabShell tab="books" select={setTab}><BooksTab status={null} scan={() => void scan()} error={statusFailed ? error : null} retry={retry} /></TabShell>;
  if (!status && !statusFailed) return <LoadingScreen shape="home" />;
  // 状態が読めない間は「本がない」「旅がない」と決めつけず、再試行を入口にする。
  if (!status) return <Screen title="REMORI" showBook={false} footer={<Button onPress={retry}>もう一度、確かめる</Button>}><ErrorLine>{error}</ErrorLine><TextButton onPress={() => router.push('/account')}>アカウント</TextButton></Screen>;
  if (nameUnknown && askName === null) return <LoadingScreen shape="home" />;
  if (askName) return <SelfName api={api} later={() => setAskName(false)} done={async name => { savedName(name); setAskName(false); }} />;
  if (status && !status.hasRemori) return <FirstSteps status={status} email={email} scan={() => void scan()} account={() => router.push('/account')} error={error} />;
  const openPage = (id: string) => { setTarget({ kind: 'page' as const, id }); setStage('page'); };
  const selectTab = (next: TabKey) => { setError(null); if (next === 'me' && tab !== 'me') setPreviousTab(tab); setTab(next); };
  const content = tab === 'home' ? <TalkHome api={api} userId={userId} deleted={id => {
    setStatus(value => value ? { ...value, books: value.books.map(book => ({ ...book, pages: book.pages.filter(page => page.id !== id) })) } : value);
    setHomeData(null); setReload(value => value + 1);
  }} status={status} register={() => setStage('new-trip')} open={openPage} scan={() => void scan()} opened={!!grant} error={error} />
    : tab === 'books' ? <BooksTab status={status} rename={renameBook} register={() => setTab('home')} open={id => { setTarget({ kind: 'page', id }); setStage('page'); }} scan={() => void scan()} error={error} retry={retry} />
    : tab === 'map' ? <MapTab status={status} preview={mapPreview} />
    : tab === 'me' ? <MeTab userId={userId} status={status} email={email} api={api} saved={savedName} scan={() => void scan()} account={() => router.push('/account')} back={() => selectTab(previousTab)} go={selectTab} />
    : grant ? <Home open={openPage} renameBook={renameBook} userId={userId} visitKey={reload} answerChange={answerChange} carry={carry} retryInsight={retryInsight} saveBefore={saveBefore} talk={onTalk ?? (() => router.push('/talk'))} data={homeData} loading={homeLoading} error={error} retry={retry} lock={() => { openGrantMemory.clear(); setGrant(null); setHomeData(null); home(); }} />
    : <RemoriLocked status={status} hasRemori={!!status?.hasRemori} scan={() => void scan()} error={error} />;
  return <TabShell tab={tab} select={selectTab} backFromMe={() => selectTab(previousTab)}>{content}</TabShell>;
}
function message(error: unknown) { return error instanceof Error ? error.message : 'うまくいかなかったみたい。もう一度、試してみよう。'; }
