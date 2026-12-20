import { LoadingGate } from '../components/loading';
import { feedback } from '../lib/feedback';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { AppState, Platform, View } from 'react-native';
import { useAndroidLinkGuard } from '../lib/use-android-link-guard';
import { Button, ErrorLine, Field, FormCard, Heading, Hero, Note, Pouch, Screen, Text, TextButton } from '../components/journey-ui';
import { ApiError, type CallApi } from '../lib/api';
import { attachPage, changeStatus, destination, dotDate, linkPage, nameError, nameRemori, pageLabel, readPage, tripTitle, type Memory, type OwnerPage, type PageView } from '../lib/page';
import { usePageAction } from '../lib/use-action';
import { MeetAgain } from './meet-again';
import { BindTrip, VideoMaking } from './bind-trip';
import { videoDestination } from '../lib/binding';
import { Conversation } from './conversation';
import { ReviewMovieWords } from './word-review';
import { confirmedMovieInsight } from '../lib/word-review';
import { CollectMedia } from './collect-media';
import { RegisterTrip } from './register-trip';
import { AccessView } from './registration-views';
import { ScannedPage } from './scanned-page';
import { SelfName } from './self-name';
import { loadStatus } from '../lib/status';
import { selfNamePrompts } from '../lib/self-name-prompts';
import { scanTag } from '../lib/nfc';
import { TouchRemori } from './touch-remori';
import { openGrantMemory } from '../lib/open-grant';
import { FlowDrafts } from '../lib/flow-drafts';
import { DeleteTrip } from './delete-trip';
import { canDeleteTrip } from '../lib/delete-trip';
import { NotificationConsent } from '../components/notification-consent';
import { BaselineIntro } from './baseline-intro';
import { BaselinePrompts } from '../lib/baseline-prompts';
import { sessionStorage } from '../lib/session-storage';
const baselinePrompts = new BaselinePrompts(sessionStorage);

export function PageFlow({ pageId, api, email, home, signOut, userId, close = home, readTag = scanTag }: { pageId: string; api: CallApi; email: string; userId: string; home: () => void; signOut: () => void; close?: () => void; readTag?: typeof scanTag }) {
  return <PageFlowRuntime key={`${userId}:${pageId}`} {...{ pageId, api, email, home, signOut, userId, close, readTag }} />;
}

function PageFlowRuntime({ pageId, api, email, home, signOut, userId, close, readTag }: { pageId: string; api: CallApi; email: string; userId: string; home: () => void; signOut: () => void; close: () => void; readTag: typeof scanTag }) {
  const [drafts] = useState(() => new Map<string, unknown>());
  const [reference, setReference] = useState(pageId);
  const [touch, setTouch] = useState(false);
  const [expired, setExpired] = useState(false);
  const [baseline, setBaseline] = useState(false);
  const baselinePending = useRef(false), baselineChecked = useRef(false);
  const [revision, setRevision] = useState(0);
  const sensitive = useRef(false), requests = useRef(new Set<AbortController>());
  const startTalk = useRef(false);
  useEffect(() => {
    const check = () => {
      if (sensitive.current && !openGrantMemory.read(userId)) {
        requests.current.forEach(request => request.abort()); sensitive.current = false; setExpired(true); setTouch(true);
      }
    };
    const timer = setInterval(check, 500);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    const pending = requests.current;
    return () => { clearInterval(timer); listener.remove(); pending.forEach(request => request.abort()); };
  }, [userId]);
  const withProof = useMemo<CallApi>(() => async <T,>(path: string, options?: Parameters<CallApi>[1]) => {
    const controller = new AbortController(); requests.current.add(controller);
    const abort = () => controller.abort();
    options?.signal?.addEventListener('abort', abort);
    if (options?.signal?.aborted) controller.abort();
    const grant = openGrantMemory.read(userId);
    const guarded = /^\/api\/trips\/[^/]+\/open$/.test(path) || /^\/api\/p\/(?!index_)/.test(path);
    if (grant && guarded) sensitive.current = true;
    try {
      const value = await api<T>(path, { ...options, proof: grant?.token, signal: controller.signal });
      if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const content = value as { memory?: { status: string } } | null;
      const privateContent = !!content?.memory && !['registered', 'collecting'].includes(content.memory.status);
      if (privateContent) sensitive.current = true;
      if (grant && (guarded || privateContent) && !openGrantMemory.read(userId)) { setExpired(true); setTouch(true); throw new ApiError('ぼくの底に、もう一度タッチしてね。', 403, 'NOT_OPENED'); }
      return value;
    }
    catch (failure) {
      if (failure instanceof ApiError && failure.code === 'NOT_OPENED') { if (grant || sensitive.current) setExpired(true); openGrantMemory.clear(); setTouch(true); }
      throw failure;
    } finally { options?.signal?.removeEventListener('abort', abort); requests.current.delete(controller); }
  }, [api, userId]);
  async function open() {
    const id = reference.startsWith('index_')
      ? (await withProof<{ pageId: string }>(`/api/trips/${reference}/open`, { method: 'POST', body: {} })).pageId
      : reference;
    if (startTalk.current && baselinePending.current) { setTouch(false); return; }
    if (startTalk.current && !baselineChecked.current) {
      const result = await withProof<{eligible:boolean}>('/api/kizuki', {query:{baseline:'1'}});
      baselineChecked.current = true;
      if (await baselinePrompts.claim(userId, result.eligible)) {
        setReference(id); baselinePending.current = true; setBaseline(true); setTouch(false); return;
      }
    }
    if (startTalk.current) await changeStatus(withProof, id, 'cooking');
    startTalk.current = false; setReference(id); setRevision(value => value + 1); setTouch(false);
  }
  async function beforeTalk() {
    startTalk.current = true;
    if (openGrantMemory.read(userId)) await open();
    else setTouch(true);
  }
  if (touch) return <TouchRemori expired={expired} readTag={readTag} api={api} userId={userId} done={open} back={close} />;
  if (baseline) return <BaselineIntro save={async answers => { await withProof('/api/kizuki', {method:'POST',body:{kind:'baseline',answers}}); }} next={async () => { baselinePending.current = false; await open(); setBaseline(false); }} />;
  return <FlowDrafts.Provider value={drafts}><PageContent key={`${reference}:${revision}`} pageId={reference} api={withProof} email={email} home={home} signOut={signOut} userId={userId} close={close} beforeTalk={beforeTalk} /></FlowDrafts.Provider>;
}

function PageContent({ pageId, api, email, home, signOut, userId, close, beforeTalk }: { pageId: string; api: CallApi; email: string; userId: string; home: () => void; signOut: () => void; close: () => void; beforeTalk: () => Promise<void> }) {
  useAndroidLinkGuard({ kind: 'page', id: pageId });
  const [view, setView] = useState<PageView | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    readPage(api, pageId, controller.signal).then((value) => { if (!controller.signal.aborted) setView(value); }).catch((e) => { if (!controller.signal.aborted) setLoadError(e); });
    return () => { alive.current = false; controller.abort(); };
  }, [api, pageId, reload]);
  async function refresh(signal?:AbortSignal) { const value = await readPage(api, pageId, signal); if (alive.current && !signal?.aborted) setView(value); }
  function content() {
    if (loadError instanceof ApiError && (loadError.code === 'MISSING' || loadError.status === 404)) return <AccessView kind="missing" subject="page" back={home} signOut={signOut} />;
    if (!view) return <Screen title="思い出の本" onBack={home}><Text>確かめているよ…</Text>{!!loadError && <><ErrorLine>{loadError instanceof Error ? loadError.message : '本を、いまは確かめられないよ。'}</ErrorLine><Button onPress={() => { setLoadError(null); setReload(reload + 1); }}>もう一度、確かめる</Button></>}</Screen>;
    if (view.state === 'otherOwner') return <AccessView kind="other-owner" subject="page" back={home} signOut={signOut} email={email} />;
    if (view.state === 'unlinked' || view.state === 'needsCode' || view.state === 'loosePage') return <Screen title="思い出を登録する" showBook={false} onBack={home} footer={<Button onPress={home}>ホームへ</Button>}><Heading>思い出の登録は、アプリから。</Heading><Hero /><Text>はじめにREMORIをつないで、「ホーム」から思い出を登録してね。</Text></Screen>;
    if (view.state === 'owner') return <OwnerFlow view={view} api={api} refresh={refresh} userId={userId} beforeTalk={beforeTalk} close={close} deleted={home} />;
    return null;
  }
  // Androidの写真選択は別Activityになりbackgroundを通知する。結ぶ前の選択は中断しない。
  const collecting = view?.state === 'owner' && view.memory?.status === 'collecting';
  return <ScannedPage close={close} closeOnBackground={!collecting}><LoadingGate loading={!view && !loadError} shape="page">{content()}</LoadingGate>{view?.state === 'owner' && view.memory && view.memory.status === 'registered' && canDeleteTrip(view.memory.status) && <DeleteTrip api={api} reference={pageId} userId={userId} title={tripTitle(view.memory)} done={home} />}</ScannedPage>;
}
export function CodeBook({ api, pageId, email, done }: { api: CallApi; pageId: string; email: string; done: () => Promise<void> }) {
  const [code, setCode] = useState('');
  const action = usePageAction();
  const wrong = action.failure instanceof ApiError && action.failure.status === 403;
  return <Screen blockBack={Platform.OS === 'android' && action.busy} title="本を、自分のものに" subtitle={wrong ? 'コードを確かめる' : 'はじめに、ひとつだけ'} footer={<><Button disabled={!code.trim()} busy={action.busy} onPress={() => void action.run(async () => { await linkPage(api, pageId, code); await done(); })}>{action.busy ? '本と、つないでいるよ…' : wrong ? 'もう一度、確かめる' : 'この本を、自分のものに'}</Button><Note>{wrong ? 'ほかの人の本なら、持ち主に聞いてね。' : 'メールの6桁とは、別のコードだよ。'}</Note></>}>
    <Heading>{wrong ? 'シールの文字を、\nもう一度見てね。' : 'REMORIの底にある\nコードを入れてね。'}</Heading><View style={{ alignSelf: 'center', width: 230, height: 185 }}><Image source={require('../../assets/remori/ornaments/bottom-sticker-guide.svg')} contentFit="contain" style={{ width: 230, height: 185 }} /><Text style={{ position: 'absolute', top: 94, left: 70, fontSize: 12 }}>XXXX-XXXX</Text></View>
    <Note>ぼくをそっと裏返すと、{'\n'}底に小さなシールがあるよ。</Note><FormCard><Field label="底のシールのコード" value={code} onChangeText={setCode} editable={!action.busy} maxLength={40} autoCapitalize="characters" autoCorrect={false} placeholder="ACDE-FHJK" /><Text style={{ fontSize: 12 }}>シールに書かれたとおりに入れてね。</Text><ErrorLine>{wrong ? 'このコードが見つからなかったよ。\nシールと同じ文字か、見てみてね。' : action.error}</ErrorLine></FormCard><Pouch><Text>コードを入れると、この本はきみしか開けなくなるよ。</Text></Pouch><Note>{email} でログイン中</Note>
  </Screen>;
}
export function LoosePage({ api, pageId, done }: { api: CallApi; pageId: string; done: () => Promise<void> }) {
  const [joined, setJoined] = useState(false);
  const action = usePageAction();
  return <Screen blockBack={Platform.OS === 'android' && action.busy} title="思い出の本" subtitle={joined ? undefined : '新しいページ'} footer={<><Button busy={action.busy} onPress={() => void action.run(async () => { if (joined) await done(); else { await attachPage(api, pageId); setJoined(true); } })}>{joined ? 'このページを開く' : action.busy ? '本と、つないでいるよ…' : 'この本に、加える'}</Button>{joined && <Note>このページに、新しい思い出を結べるよ。</Note>}</>}>
    <Heading>{joined ? 'この本に、\n加わったよ。' : '新しいページだね。\nきみの本に、加えよう。'}</Heading><Hero gesture={joined?'hop':'nod'} />{joined && <Pouch><Text>また、思い出を結べるね。{'\n'}次はどんな景色に会うのかな。</Text></Pouch>}<ErrorLine>{action.error}</ErrorLine>
  </Screen>;
}
export function NameRemori({ api, done }: { api: CallApi; done: () => Promise<void> }) {
  const [name, setName] = useState('リモリ');
  const action = usePageAction(), invalid = nameError(name);
  return <Screen blockBack={Platform.OS === 'android' && action.busy} title="きみのREMORI" subtitle="これから、よろしくね" footer={<><Button disabled={!!invalid} busy={action.busy} onPress={() => void action.run(async () => { await nameRemori(api, name); await done(); })}>この名前で、はじめる</Button><Note>そのまま「リモリ」でも大丈夫。</Note></>}>
    <Heading>ぼくのこと、{'\n'}なんて呼ぶ？</Heading><Hero /><FormCard><Field label="ぼくの名前" value={name} onChangeText={setName} editable={!action.busy} placeholder="好きな名前を入れてね" />{invalid ? <ErrorLine>{invalid}</ErrorLine> : <Text style={{ fontSize: 12, lineHeight: 20.4 }}>話すとき、この名前で出てくるよ。</Text>}<ErrorLine>{action.error}</ErrorLine></FormCard><Pouch><Text>きみに呼んでもらうの、{'\n'}楽しみだな。</Text></Pouch>
  </Screen>;
}
export function WaitingForTrip({ api, pageId, memory, refresh, edit }: { api: CallApi; pageId: string; memory: Memory; refresh: () => Promise<void>; edit: () => void }) {
  const action = usePageAction();
  return <Screen blockBack={Platform.OS === 'android' && action.busy} title={tripTitle(memory)} subtitle={dotDate(memory.start_date)} footer={<><Button busy={action.busy} onPress={() => void action.run(async () => { await changeStatus(api, pageId, 'collecting'); await refresh(); })}>終わったよ</Button><TextButton disabled={action.busy} onPress={edit}>思い出の情報を直す</TextButton></>}><Heading>終わったら、話を聞かせて。</Heading><Hero /><Pouch><Text>終わったら、目次からこの思い出を開いてね。{'\n'}写真を選んだら、REMORIにさわって話そう。</Text></Pouch><ErrorLine>{action.error}</ErrorLine></Screen>;
}
function OwnerFlow({ view, api, refresh, userId, beforeTalk, close, deleted }: { view: OwnerPage; api: CallApi; refresh: () => Promise<void>; userId: string; beforeTalk: () => Promise<void>; close: () => void; deleted: () => void }) {
  const previousVideo = useRef(view.video?.status);
  useEffect(() => {
    if (['queued', 'rendering'].includes(previousVideo.current ?? '') && view.video?.status === 'done') feedback('videoReady');
    previousVideo.current = view.video?.status;
  }, [view.video?.status]);
  const [editing, setEditing] = useState(false);
  const [askingSelfName, setAskingSelfName] = useState(false);
  const [removed, setRemoved] = useState(false);
  const route = destination(view);
  const renderDelete = (disabled: boolean) => view.memory && canDeleteTrip(view.memory.status) ? <DeleteTrip api={api} reference={view.page.id} userId={userId} title={tripTitle(view.memory)} done={() => setRemoved(true)} disabled={disabled} /> : null;
  if (removed) return <DeletedTrip done={deleted} />;
  if (askingSelfName) return <SelfName api={api} done={async () => { await refresh(); setAskingSelfName(false); }}/>;
  if (route === 'name') return <NameRemori api={api} done={async () => {
    // ログイン直後に聞いた名前を、本の登録で再び聞かない。直接本から来た人には一度だけ聞く。
    const status = await loadStatus(api);
    const show = await selfNamePrompts.claim(userId, status.selfName);
    await refresh();
    setAskingSelfName(show);
  }} />;
  if (route === 'register' || editing) return <RegisterTrip userId={userId} api={api} pageId={view.page.id} pageLabel={pageLabel(view.page.position)} initial={view.memory} done={async () => { await refresh(); setEditing(false); }} cancel={view.memory ? () => setEditing(false) : undefined} />;
  if (route === 'wait' && view.memory) return <WaitingForTrip api={api} pageId={view.page.id} memory={view.memory} refresh={refresh} edit={() => setEditing(true)} />;
  if (route === 'collect' && view.memory) return <CollectMedia api={api} pageId={view.page.id} userId={userId} memory={view.memory} media={view.media} refresh={refresh} edit={() => setEditing(true)} beforeTalk={beforeTalk} deleted={close} />;
  if (view.memory?.status === 'simmering' && view.wordReview?.state === 'pending') return <ReviewMovieWords api={api} pageId={view.page.id} initial={{ ...view.wordReview, insight: confirmedMovieInsight(view.chat) }} media={view.media} done={refresh} close={close} />;
  if (view.memory?.status === 'cooking') return <BeforeFirstConversation api={api} userId={userId}><Conversation userId={userId} api={api} pageId={view.page.id} memory={view.memory} media={view.media} initialItems={view.chat} name={view.remoriName ?? 'リモリ'} finished={refresh} onBack={close} renderDelete={renderDelete} /></BeforeFirstConversation>;
  if (view.memory) {
    const destination = videoDestination(view);
    if (destination === 'bound') return <MeetAgain api={api} view={view} refresh={refresh} />;
    if (destination === 'ready') return <BindTrip key={view.memory.status} api={api} pageId={view.page.id} pageLabel={pageLabel(view.page.position)} memory={view.memory} video={view.video} poster={view.media.find(item => item.kind === 'photo')?.url} summary={view.summary ?? null} media={view.media} insight={confirmedMovieInsight(view.chat)} refresh={refresh} initialStep="ready" renderDelete={renderDelete} />;
    return <VideoMaking memory={view.memory} video={view.video} failed={view.video?.status === 'failed'} refresh={refresh} retry={async()=>{await api(`/api/p/${view.page.id}/retry-video`,{method:'POST',body:{}});await refresh();}} summary={view.summary ?? null} media={view.media} pageLabel={pageLabel(view.page.position)} notification={<NotificationConsent userId={userId} api={api} />} deletion={renderDelete(false)} />;
  }
  return null;
}
// 更新前に話し始めた人にも、最初の振り返りを結ぶ前に入口を一度だけ見せる。
function BeforeFirstConversation({ api, userId, children }: React.PropsWithChildren<{api:CallApi;userId:string}>) {
  const [show,setShow] = useState<boolean|null>(null);
  useEffect(() => {
    let live=true;
    void api<{eligible:boolean}>('/api/kizuki',{query:{baseline:'1'}}).then(async result => {
      if (!live) return;
      const claimed=await baselinePrompts.claim(userId,result.eligible);
      if(live)setShow(claimed);
    }).catch(()=>{if(live)setShow(false);});
    return ()=>{live=false;};
  },[api,userId]);
  if(show===null)return <LoadingGate loading shape="page"><></></LoadingGate>;
  if(show)return <BaselineIntro save={async answers=>{await api('/api/kizuki',{method:'POST',body:{kind:'baseline',answers}});}} next={async()=>setShow(false)}/>;
  return children;
}
// 会話の書きかけを守る戻る制限を解除し、通信・録音の後片付けをしてからホームへ。
function DeletedTrip({ done }: { done: () => void }) {
  useEffect(() => { done(); }, [done]);
  return <View />;
}
// 前半の画面見本だけが使う旧終点。実際のOwnerFlowは会話・動画・結ぶへ進む。
export function LaterStage({ memory }: { memory: Memory | null }) {
  return <Screen title={memory ? tripTitle(memory) : '思い出の登録'} subtitle={dotDate(memory?.start_date ?? null)}><Heading>この思い出のつづきは、{'\n'}もう少し待っていてね。</Heading><Hero mood="nod" /></Screen>;
}
