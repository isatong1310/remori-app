import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import type { SharedValue } from 'react-native-reanimated';
import { randomUUID } from 'expo-crypto';
import { AccessibilityInfo, Platform, ScrollView, View } from 'react-native';
import { Button, ErrorLine, Field, FormCard, Screen, Text } from '../components/talk-ui';
import { TalkNight, useTalkNight } from '../components/talk-night';
import { SeatedRemori } from '../components/seated-remori';
import { useTextLayout } from '../lib/text-layout';
import { feedback } from '../lib/feedback';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { TalkSession, type TalkState, type TalkDraft } from '../lib/talk-session';
import { validOwnQuestion } from '../lib/talk';
import { ChatBubble, ConversationInput, Thinking } from './conversation';
import type { CallApi } from '../lib/api';
import { presentationReader } from '../lib/conversation-presentation';
import { useMemoryWeight } from '../lib/use-memory-weight';
import { ConversationThread } from './conversation-thread';
import { talkThreadMessages } from '../lib/conversation-thread';

export function KizukiTalk(props: Parameters<typeof KizukiTalkRuntime>[0]) {
  return <TalkNight><KizukiTalkRuntime {...props}/></TalkNight>;
}
function KizukiTalkRuntime({ api, readProof, home, blocked, draft }: { api: CallApi; readProof: () => string | undefined; home: () => void; blocked: () => void; draft?: TalkDraft }) {
  const { leave } = useTalkNight()!;
  const leaveHome = useCallback(() => { void leave(home); }, [leave, home]);
  const session = useMemo(() => new TalkSession({ api, createClientId: randomUUID, readProof, home: leaveHome, blocked, draft, onReply: () => feedback('reply') }), [api, readProof, leaveHome, blocked, draft]);
  const readPresentation = useMemo(() => presentationReader(session.getSnapshot), [session]);
  const state = useSyncExternalStore(session.subscribe, readPresentation, readPresentation);
  const memoryWeight = useMemoryWeight(session);
  useEffect(() => {
    let cancelled = false; session.activate();
    queueMicrotask(() => { if (!cancelled) void session.open(); });
    return () => { cancelled = true; session.dispose(); };
  }, [session]);
  return <KizukiTalkView state={state} actions={session} home={home} memoryWeight={memoryWeight} composer={<SessionInput session={session} disabled={state.busy || state.needsReload}/>}/>;
}
function SessionInput({ session, disabled }: { session: TalkSession; disabled: boolean }) {
  const readInput = useCallback(() => session.getSnapshot().input, [session]);
  const input = useSyncExternalStore(session.subscribe, readInput, readInput);
  return <ConversationInput hints={false} input={input} setInput={session.setInput} send={() => void session.send()} disabled={disabled}/>;
}
type Actions = Pick<TalkSession, 'setInput' | 'setOwnQuestion' | 'rewrite' | 'accept' | 'decline' | 'send' | 'carry' | 'reload'>;
export function KizukiTalkView({ state, actions, home, composer, memoryWeight }: { state: Omit<TalkState, 'input'> & { hasInput: boolean }; actions: Actions; home: () => void; composer: ReactNode; memoryWeight: SharedValue<number> }) {
  const night = useTalkNight()!;
  const { height, largeText } = useTextLayout();
  const scroll = useRef<ScrollView>(null), reduced = useReducedMotion();
  const readingThread = useRef(false);
  const disabled = state.busy || state.needsReload;
  const finished = state.phase === 'done' || state.phase === 'declined';
  const hasOffer = state.items.some(i => i.kind === 'offer');
  const canMessage = state.phase !== null && state.phase !== 'invite' && !finished && !hasOffer;
  const status = state.busy ? state.slow ? 'もう少し、考えてるよ。' : 'きみの話を、たどってるよ。' : null;
  useEffect(() => { if (Platform.OS === 'ios' && status) AccessibilityInfo.announceForAccessibility(status); }, [status]);
  return <Screen blockBack={state.loading || state.busy || (!state.needsReload && (state.hasInput || (state.rewriting && !!state.ownQuestion.trim())))} title="ぼくと話す" onBack={home} showBook={false} scrollRef={scroll}
    onContentSizeChange={() => { if (!readingThread.current) scroll.current?.scrollToEnd({ animated: !reduced }); }}
    scene={<SeatedRemori speaking={!!state.draft || (!state.busy && state.items.at(-1)?.kind === 'remori')} happy={state.phase === 'done'} trigger={`${state.items.length}:${!!state.draft}`} memoryWeight={memoryWeight} compact={height < 740 || largeText}/>}
    footer={canMessage ? composer : undefined}>
    {state.loading && <Text accessibilityLiveRegion="polite">ひらいているよ</Text>}
    {state.items.map((item, index) => item.kind === 'offer' ? <FormCard key={index}>
      <Text>{item.question}</Text>
      {!finished && <View style={{gap:10,paddingTop:8}}>
        {state.rewriting && <Field label="自分の言葉にする" multiline value={state.ownQuestion} onChangeText={actions.setOwnQuestion} editable={!disabled} style={{minHeight:100}}/>}
        <Button disabled={disabled || (state.rewriting && !validOwnQuestion(state.ownQuestion))} onPress={() => void actions.carry(state.rewriting ? 'rewrite' : 'keep')}>この問いを持っていく</Button>
        {!state.rewriting && <Button secondary disabled={disabled} onPress={actions.rewrite}>自分の言葉にする</Button>}
        <Button secondary disabled={disabled} onPress={() => void actions.carry('skip')}>今回はいい</Button>
      </View>}
    </FormCard> : <View key={index} style={{gap:14}}>
      <ChatBubble plain item={{kind:item.kind === 'me' ? 'me' : 'memoreat',text:item.text}} media={[]} name="REMORI" index={index}/>
      {index === 0 && state.phase === 'invite' && <View style={{gap:10}}><Button disabled={disabled} onPress={() => void actions.accept()}>いいよ</Button><Button secondary disabled={disabled} onPress={() => void actions.decline()}>また今度</Button></View>}
    </View>)}
    {!!state.draft && <ChatBubble plain item={{kind:'memoreat',text:state.draft}} media={[]} name="REMORI"/>}
    {state.busy && !state.draft && <Thinking name="REMORI" slow={state.slow}/>}
    <ErrorLine>{state.error}</ErrorLine>
    {state.error && <Button secondary busy={state.busy} onPress={() => void actions.reload()}>もう一度、確かめる</Button>}
    <ConversationThread items={talkThreadMessages(state.items)} media={[]} onExpandedChange={expanded => { readingThread.current = expanded; }}/>
    {finished && !state.needsReload && !state.busy && <Button onPress={() => void night.leave(home)}>ホームに戻る</Button>}
  </Screen>;
}
