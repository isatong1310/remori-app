import { useBookshelfNavigation } from '../lib/bookshelf-navigation';
import { PendingQuestion } from './pending-question';
import { Entrance } from '../components/motion';
import { ThinkingRemori } from '../components/remori-life';
import { TalkNight, talkColor as c, useTalkNight } from '../components/talk-night';
import { tripTalkColor as tc } from '../lib/talk-colors';
import { TripTalkScreen } from '../components/trip-talk-ui';
import { TripTalkWaiting } from '../components/trip-talk-waiting';
import { PhotoPreparation } from '../components/photo-preparation';
import { TripTalkProgress } from '../components/talk-progress';
import { Pressable } from '../components/feedback-pressable';
import { feedback, useNewInsightFeedback } from '../lib/feedback';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react';
import { AccessibilityInfo, Keyboard, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { Button, ErrorLine, Note, Pouch, SoftWords, Text, TextButton, nightInput } from '../components/talk-ui';
import { VideoThumb } from '../components/video-thumb';
import type { CallApi } from '../lib/api';
import { canWrap, chatContent, waitingForReaction, type ChatItem, type Reaction } from '../lib/chat';
import { splitTripTalk } from '../lib/trip-talk';
import { InsightCard } from './insight-card';
import { ChatSession, type ChatDraft } from '../lib/chat-session';
import { useFlowDraft } from '../lib/flow-drafts';
import { dotDate, tripTitle, type Media, type Memory } from '../lib/page';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { theme as t } from '../theme';
import { useTextLayout } from '../lib/text-layout';
import { useVoiceInput } from '../lib/voice';
import { presentationReader } from '../lib/conversation-presentation';
import { ConversationThread } from './conversation-thread';

export function ChatPhoto({ item }: { item: Media }) {
  return item.kind === 'photo' ? <Image source={{ uri: item.url }} contentFit="cover" style={StyleSheet.absoluteFill} /> : <VideoThumb uri={item.url} />;
}
export function ChatBubble({ item, media, name, index = 0, plain = false }: { index?: number; item: Extract<ChatItem, { text: string }>; media: Media[]; name: string; plain?: boolean }) {
  const night = useTalkNight();
  const content = plain ? { words: item.text, photo: null } : chatContent(item.text, media.length), me = item.kind === 'me';
  const body = <><Text style={styles.label}>{me ? 'あなた' : name}</Text>{content.photo && <View style={[styles.photo, me && { alignSelf: 'flex-end', width: 160 }]}><ChatPhoto item={media[content.photo - 1]} /></View>}{!!content.words && <Text style={styles.words}>{content.words}</Text>}</>;
  return <Entrance index={index} from={me ? 'right' : 'left'}>{night ? <SoftWords><View style={[{ gap: 6, paddingVertical: 12 }, me && { marginLeft: 36, paddingTop: 22, borderTopWidth: 1, borderColor: c.line }]}>{body}</View></SoftWords> : me ? <View style={styles.me}>{body}</View> : <Pouch animate={false}>{body}</Pouch>}</Entrance>;
}
function ReplyIdentity({ name }: { name: string }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Image accessible={false} source={require('../../assets/remori/seated/normal.webp')} contentFit="contain" style={{ width: 40, height: 40 }} /><Text style={[styles.label, { marginBottom: 0 }]}>{name}</Text></View>;
}
function TripBubble({ item, media, name }: { item: Extract<ChatItem, { text: string }>; media: Media[]; name: string }) {
  const content = chatContent(item.text, media.length), me = item.kind === 'me';
  return <View testID={me ? 'trip-talk-me' : 'trip-talk-reply'} style={me ? styles.tripMe : styles.tripReply}>
    {me ? <Text style={[styles.label, { textAlign: 'right' }]}>あなた</Text> : <ReplyIdentity name={name} />}
    {!!content.words && <Text style={styles.words}>{content.words}</Text>}
    {!!content.photo && <View style={styles.tripPhoto}><ChatPhoto item={media[content.photo - 1]} /></View>}
  </View>;
}
export function PhotoPicker({ media, disabled, pick, selected = null }: { media: Media[]; disabled: boolean; pick: (index: number) => void; selected?: number | null }) {
  return <View accessibilityLabel="話す場面を選ぶ" style={{ gap: 8, marginTop: 4 }}>
    <Note>話す場面を選んでね。横に動かして探せるよ。</Note>
    <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ gap: 8, paddingBottom: 6 }} keyboardShouldPersistTaps="handled">
      {media.map((item, index) => <Pressable key={item.id} sound="select" accessibilityRole="button" accessibilityLabel={`${index + 1}番目の${item.kind === 'photo' ? '写真' : '動画'}を添える`} accessibilityState={{ selected: selected === index + 1, disabled }} disabled={disabled} onPress={() => pick(index + 1)} style={[styles.pick, { width: 96, borderColor: selected === index + 1 ? tc.accent : c.line }]}>
        <View style={{ width: 92, height: 69 }}><ChatPhoto item={item} /></View>
        <Text style={{ fontSize: 12, lineHeight: 20, textAlign: 'center', paddingVertical: 4 }}>{selected === index + 1 ? '✓ ' : ''}{index + 1}　{item.kind === 'photo' ? '写真' : '動画'}</Text>
      </Pressable>)}
    </ScrollView>
  </View>;
}
export function Thinking({ name, slow }: { name: string; slow: boolean }) {
  const night = useTalkNight();
  return <Pouch>{!night && <ThinkingRemori/>}<Text accessibilityLiveRegion="polite" style={styles.label}>{name}　—　{slow ? 'もう少し、考えてるよ。' : 'きみの話を、たどってるよ。'}</Text></Pouch>;
}

// 旅とたとえ話で、同じ入力欄・文字拡大時の並び・送信ボタンを使う。
export function ConversationInput({ input, setInput, send, disabled, talking = true, waiting = false, hints = true, wrap, collapseEmpty = false, attached = false }: { input: string; setInput: (value: string) => void; send: () => void; disabled: boolean; talking?: boolean; waiting?: boolean; hints?: boolean; wrap?: () => void; collapseEmpty?: boolean; attached?: boolean }) {
  const night = useTalkNight();
  const { largeText } = useTextLayout();
  const [inputHeight, setInputHeight] = useState(46);
  const sendDisabled = disabled || (talking && !input.trim() && !attached);
  return <>
    <View style={[styles.composer, !!night && { backgroundColor: c.surface, borderColor: c.input },largeText && {flexDirection:'column',alignItems:'stretch'}]}><TextInput accessibilityLabel={hints ? 'REMORIに話す' : '話す'} multiline numberOfLines={1} onContentSizeChange={(event) => setInputHeight(Math.min(128, Math.max(46, event.nativeEvent.contentSize.height)))} value={input} maxLength={1000} editable={!disabled && talking} placeholder={hints ? waiting ? '上の「この思い出のあなた」に答えてね' : '思いつくまま、話してね' : undefined} keyboardAppearance={night ? 'dark' : 'default'} placeholderTextColor={night ? c.muted : t.color.muted} onChangeText={setInput} style={[styles.input, !!night && nightInput,{height:collapseEmpty && !input ? 46 : inputHeight},largeText && {flex:undefined,minHeight:100,maxHeight:220}]} /><Pressable sound="send" primary tone="red" accessibilityRole="button" accessibilityLabel="送る" accessibilityState={{disabled:sendDisabled}} disabled={sendDisabled} onPress={send} style={[styles.send,largeText && {width:'100%'},sendDisabled && {backgroundColor:night ? c.disabled : t.color.disabled}]}><Text style={{fontSize:16,color:sendDisabled ? night?.trip ? c.muted : t.color.muted : t.color.background}}>送る ▷</Text></Pressable></View>
    {wrap ? <TextButton onPress={wrap}>そろそろ結ぶ（短く終える）</TextButton> : hints && <Note>うまく話そうとしなくて、大丈夫。</Note>}
  </>;
}
function TalkDetails({ items, media, name, guide }: { items: ChatItem[]; media: Media[]; name: string; guide: boolean }) {
  const [open, setOpen] = useState<'guide' | 'history' | null>(null);
  if (!guide && !items.length) return null;
  return <View style={{ gap: 10 }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {guide && <Pressable accessibilityRole="button" accessibilityLabel="この思い出で話すこと" accessibilityState={{ expanded: open === 'guide' }} onPress={() => setOpen(value => value === 'guide' ? null : 'guide')} style={{ minHeight: 44, justifyContent: 'center', flexGrow: 1 }}><Text style={{ fontSize: 13, color: t.color.muted, textAlign: 'center' }}>この思い出で話すこと{open === 'guide' ? '　▲' : '　▼'}</Text></Pressable>}
      {items.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="これまでの話" accessibilityState={{ expanded: open === 'history' }} onPress={() => setOpen(value => value === 'history' ? null : 'history')} style={{ minHeight: 44, justifyContent: 'center', flexGrow: 1 }}><Text style={{ fontSize: 13, color: t.color.muted, textAlign: 'center' }}>これまでの話{open === 'history' ? '　▲' : '　▼'}</Text></Pressable>}
    </View>
    {guide && open === 'guide' && <View style={styles.tripReply}><Text style={styles.words}>① いちばん残したい場面{'\n'}② この思い出のあなた{'\n'}③ 残したい理由</Text><Text style={[styles.label, { marginTop: 6, marginBottom: 0 }]}>話したことは、思い出の動画になって、ぼくに結ばれるよ。途中で「そろそろ結ぶ」も押せるよ。</Text></View>}
    {open === 'history' && items.map((item, index) => item.kind === 'insight' ? <View key={item.id} style={styles.tripReply}><Text style={styles.label}>この思い出のあなた</Text><Text style={styles.words}>{item.label}</Text></View> : <TripBubble key={index} item={item} media={media} name={name}/>)}
  </View>;
}
// 文章を先に読み、写真を手がかりに答えられる、小さなREMORI付きのカード。
function TalkCard({ item, media, name, choices, choose, choosing = false }: { item: Extract<ChatItem, { text: string }>; media: Media[]; name: string; choices: string[]; choose: (text: string) => void; choosing?: boolean }) {
  const content = chatContent(item.text, media.length);
  return <View testID="talk-card" style={styles.tripReply}>
    <ReplyIdentity name={name} />
    {!!content.words && <Text style={styles.cardWords}>{content.words}</Text>}
    {!!content.photo && !choosing && <View testID="talk-card-photo" style={styles.tripPhoto}><ChatPhoto item={media[content.photo - 1]} /></View>}
    {choices.length > 0 && <View style={styles.choices}>{choices.map((choice) => <Pressable key={choice} sound="select" accessibilityRole="button" accessibilityLabel={`${choice}、を入れる`} onPress={() => choose(choice)} style={styles.choice}><Text style={{ fontSize: 15, lineHeight: 22 }}>{choice}</Text></Pressable>)}</View>}
    {choices.length > 0 && <Text style={[styles.label, { marginBottom: 0 }]}>押した言葉に、足して話してもいいよ。</Text>}
  </View>;
}
// 声で話す・文字で書く（本の旅の会話だけ。たとえ話は ConversationInput のまま）
export function VoiceComposer({ input, setInput, send, disabled, talking = true, waiting = false, wrap, onListening, onBusy, attached = false }: { input: string; setInput: (value: string) => void; send: () => void; disabled: boolean; talking?: boolean; waiting?: boolean; wrap?: () => void; onListening?: (listening: boolean) => void; onBusy?: (busy: boolean) => void; attached?: boolean }) {
  const night = useTalkNight();
  const voice = useVoiceInput(input, setInput);
  const { largeText } = useTextLayout();
  useEffect(() => { onListening?.(voice.listening); }, [onListening, voice.listening]);
  useEffect(() => { onBusy?.(voice.busy); }, [onBusy, voice.busy]);
  const [typing, setTyping] = useState(false);
  const [writing, setWriting] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setWriting(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setWriting(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const hasText = !!input.trim();
  const hasContent = hasText || attached;
  const compactText = writing && (typing || hasContent) && !voice.busy;
  if (!voice.available) return <>{Platform.OS === 'android' && <Note>いまは声が使えないみたい。文字で書いてね。</Note>}<ConversationInput collapseEmpty input={input} setInput={setInput} send={send} disabled={disabled} talking={talking} waiting={waiting} wrap={wrap} attached={attached} /></>;
  return <>
    {waiting && <Note>上の「この思い出のあなた」に答えてね</Note>}
    {(typing || hasText || attached) && <View style={[styles.composer, largeText && { flexDirection: 'column', alignItems: 'stretch' }, !!night && { backgroundColor: c.surface, borderColor: c.input }]}><TextInput accessibilityLabel="REMORIに話す" autoFocus={typing} onFocus={() => setWriting(true)} multiline value={input} maxLength={1000} editable={!disabled && talking && !voice.busy} placeholder="思いつくまま、話してね" keyboardAppearance={night ? 'dark' : 'default'} placeholderTextColor={night ? c.muted : t.color.muted} onChangeText={setInput} style={[styles.input, !!night && nightInput, { maxHeight: compactText ? 96 : 140 }, largeText && { flex: undefined, minHeight: 100, maxHeight: 220 }]} />
      {compactText && <Pressable sound="send" primary tone="red" accessibilityRole="button" accessibilityLabel="送る" accessibilityState={{ disabled: disabled || !hasContent }} disabled={disabled || !hasContent} onPress={send} style={[styles.send, largeText && { width: '100%' }, (disabled || !hasContent) && { backgroundColor: night ? c.disabled : t.color.disabled }]}><Text style={{ fontSize: 16, color: disabled || !hasContent ? night ? c.muted : t.color.muted : t.color.background }}>送る ▷</Text></Pressable>}
    </View>}
    {!compactText && <View style={{ flexDirection: largeText ? 'column' : 'row', gap: 8 }}>
      <Pressable sound={false} primary={!hasContent} tone={voice.busy || hasContent ? night ? undefined : 'white' : 'red'} accessibilityRole="button" accessibilityLabel={voice.busy ? '話し終わった' : '声で話す'} accessibilityState={{ disabled: disabled && !voice.busy }} disabled={disabled && !voice.busy} onPress={() => void (voice.busy ? voice.stop() : voice.start())} style={[styles.voice, voice.busy && styles.voiceOn, hasContent && !voice.busy && styles.voiceQuiet, !!night && (voice.busy || hasContent) && { backgroundColor: c.surface, borderColor: c.input }, disabled && !voice.busy && { backgroundColor: night ? c.disabled : t.color.disabled }, largeText && { flex: undefined, padding: 12 }]}>
        <Text style={{ fontSize: 16, color: voice.busy || hasContent ? night ? tc.accent : t.color.action : disabled ? night ? c.muted : t.color.muted : t.color.background }}>{voice.busy ? '● 話し終わった' : hasText ? '続けて声で話す' : '声で話す'}</Text>
      </Pressable>
      {hasContent ? <Pressable sound="send" primary tone="red" accessibilityRole="button" accessibilityLabel="送る" accessibilityState={{ disabled: disabled || voice.busy }} disabled={disabled || voice.busy} onPress={send} style={[styles.send, { flex: largeText ? undefined : 1, width: largeText ? '100%' : 84 }, (disabled || voice.busy) && { backgroundColor: night ? c.disabled : t.color.disabled }]}><Text style={{ fontSize: 16, color: disabled || voice.busy ? t.color.muted : t.color.background }}>送る ▷</Text></Pressable>
        : !typing && <Pressable accessibilityRole="button" accessibilityLabel="文字で書く" disabled={disabled} onPress={() => setTyping(true)} style={[styles.send, { flex: largeText ? undefined : 1, width: largeText ? '100%' : 84, backgroundColor: night ? c.surface : t.color.background, borderWidth: 1.5, borderColor: night ? c.input : t.color.input }]}><Text style={{ fontSize: 15, color: t.color.ink }}>文字で書く</Text></Pressable>}
    </View>}
    {voice.busy && <Text accessibilityLiveRegion="polite" style={[styles.label, { textAlign: 'center', marginBottom: 0 }]}>聞いてるよ。話し終わったら、もう一度押してね。</Text>}
    {!!voice.error && <Text accessibilityRole="alert" style={{ fontSize: 13, color: t.color.action, textAlign: 'center' }}>{voice.error}</Text>}
    {wrap ? <TextButton disabled={voice.busy} onPress={wrap}>そろそろ結ぶ（短く終える）</TextButton> : <Note>{voice.busy ? '声は、文字にしているよ。' : hasContent ? '言葉を直してから送れるよ。場面だけでも大丈夫。' : '声は文字にして、確かめてから送れるよ。'}</Note>}
  </>;
}
type Insight = Extract<ChatItem, { kind: 'insight' }>;
type InsightRenderer = (item: Insight, disabled: boolean, react: (reaction: Reaction, words: string) => void) => React.ReactNode;
function SessionVoiceComposer({ session, media, asksPick, ...props }: Omit<ComponentProps<typeof VoiceComposer>, 'input' | 'setInput'> & { session: ChatSession; media: Media[]; asksPick: boolean }) {
  const readInput = useCallback(() => session.getSnapshot().input, [session]);
  const input = useSyncExternalStore(session.subscribe, readInput, readInput);
  const readPhoto = useCallback(() => session.getSnapshot().selectedPhoto, [session]);
  const selected = useSyncExternalStore(session.subscribe, readPhoto, readPhoto);
  const [picker, setPicker] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const item = selected ? media[selected - 1] : undefined;
  const unavailable = props.disabled || voiceBusy;
  return <>
    {item && <View style={styles.attachment}>
      <View style={{ width: 44, height: 33, overflow: 'hidden', borderRadius: 4 }}><ChatPhoto item={item}/></View>
      <Text style={{ flex: 1, fontSize: 12, lineHeight: 20 }}>{selected}番目の{item.kind === 'photo' ? '写真' : '動画'}を添える</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="添える場面を外す" disabled={unavailable} onPress={() => session.selectPhoto(null)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Text>×</Text></Pressable>
    </View>}
    {picker && !asksPick && <PhotoPicker media={media} disabled={unavailable} selected={selected} pick={index => { session.selectPhoto(index); setPicker(false); }}/>}
    <VoiceComposer {...props} attached={!!item} input={input} setInput={session.setInput} onBusy={busy => { setVoiceBusy(busy); props.onBusy?.(busy); }}/>
    {!asksPick && media.length > 0 && !props.disabled && <Pressable accessibilityRole="button" accessibilityLabel="写真・動画を添える" accessibilityState={{ expanded: picker, disabled: voiceBusy }} disabled={voiceBusy} onPress={() => setPicker(!picker)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ textAlign: 'center', fontSize: 12, lineHeight: 20, color: c.muted }}>{picker ? '場面を閉じる' : item ? '添える場面を変える' : '写真・動画を添える'}{picker ? '　−' : '　＋'}</Text></Pressable>}
  </>;
}
export function Conversation(props: Parameters<typeof ConversationRuntime>[0]) {
  return <TalkNight trip><ConversationRuntime {...props}/></TalkNight>;
}
function ConversationRuntime({ userId, api, pageId, memory, media, initialItems, name, finished, renderInsight, onBack, renderDelete }: { userId?: string; api: CallApi; pageId: string; memory: Memory; media: Media[]; initialItems: ChatItem[]; name: string; finished: () => Promise<void>; renderInsight?: InsightRenderer; onBack?: () => void; renderDelete?: (disabled: boolean) => React.ReactNode }) {
  const books = useBookshelfNavigation(), night = useTalkNight();
  const draft = useFlowDraft<ChatDraft>(`chat:${pageId}`, () => ({ input: '' }));
  // viewを読み直す場合はsession.reloadで状態を置きかえる。入力のたびには作り直さない。
  const session = useMemo(() => new ChatSession({ api, pageId, userId, initial: initialItems, mediaCount: media.length, finished, draft, onReplyStarted: () => feedback('reply') }), [api, pageId, userId, draft]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { session.setOnFinished(finished); }, [session, finished]);
  const readPresentation = useMemo(() => presentationReader(session.getSnapshot), [session]);
  const state = useSyncExternalStore(session.subscribe, readPresentation, readPresentation);
  useNewInsightFeedback(state.items.findLast(item => item.kind === 'insight')?.id ?? null);
  const scroll = useRef<ScrollView>(null), reduced = useReducedMotion();
  useEffect(() => {
    let cancelled = false;
    session.activate();
    queueMicrotask(() => { if (!cancelled) void session.start(); });
    return () => { cancelled = true; session.dispose(); };
  }, [session]);
  const waiting = waitingForReaction(state.items), talking = state.items.length > 0;
  const last = state.items.at(-1);
  const status = state.preparing ? media.some(item => item.kind === 'photo') ? '写真を見て、話す手がかりを探しているよ。' : '動画の日時を確かめて、話す準備をしているよ。' : state.busy ? state.slow ? 'もう少し、考えてるよ。' : 'きみの話を、たどってるよ。' : null;
  useEffect(() => {
    // iOSにはLiveRegionがないので、待機に入ったときだけ既存の文言を読む。
    if (Platform.OS === 'ios' && status) AccessibilityInfo.announceForAccessibility(status);
  }, [status]);
  const asksPick = !state.needsReload && !state.busy && !state.preparing && !state.finished && !waiting && last?.kind === 'memoreat' && chatContent(last.text, media.length).pick && media.length > 0;
  const disabled = state.busy || state.preparing || waiting || state.finished || state.needsReload;
  const { history, current } = splitTripTalk(state.items);
  const latestMe = current.find((item): item is Extract<ChatItem, { text: string }> => item.kind === 'me');
  const replies = current.filter(item => item.kind !== 'me');
  const replyLayout = useRef({ y: 0, height: 0 }), viewportHeight = useRef(0);
  const revealPending = useRef(true);
  const hasReply = replies.length > 0 || !!state.draft;
  const showingCurrent = hasReply || state.busy || state.preparing;
  const revealReply = useCallback((height?: number) => {
    // 再描画で同じ高さのonLayoutが届いても、本人が読んでいる位置は動かさない。
    if (height !== undefined && height === viewportHeight.current) return;
    if (height !== undefined) viewportHeight.current = height;
    const { y, height: contentHeight } = replyLayout.current;
    // 本人のラベルも入るなら、発言を含めて見せる。狭いときだけ返事の冒頭へ。
    const target = y + Math.min(contentHeight, 180) > viewportHeight.current ? y : 0;
    scroll.current?.scrollTo({ y: target, animated: !reduced });
  }, [reduced]);
  // 新しい返事の冒頭へ一度だけ移動する。続きが届いても読んでいる位置を奪わない。
  useLayoutEffect(() => {
    revealPending.current = true;
  }, [latestMe, hasReply, showingCurrent]);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [insightEditing, setInsightEditing] = useState(false);
  return <TripTalkScreen onBack={onBack} blockBack={state.busy || voiceBusy || ((state.hasInput || !!state.selectedPhoto) && !state.needsReload) || insightEditing} title={tripTitle(memory)} subtitle={dotDate(memory.start_date)} scrollRef={scroll} onViewportChange={revealReply} progress={<TripTalkProgress items={state.items} finished={state.finished}/>} footer={waiting || state.finished ? null : state.preparing ? <><TextButton onPress={() => void night?.leave(books)}>本棚に戻る</TextButton><Note>選んだ写真と、確かめ終わった分は残るよ。戻ってから続きを準備できるよ。</Note></> : <SessionVoiceComposer session={session} media={media} asksPick={asksPick} send={() => void session.send()} disabled={disabled} talking={talking} waiting={waiting} wrap={!disabled && !state.hasInput && !state.selectedPhoto && canWrap(state.items) ? () => void session.wrap() : undefined} onBusy={setVoiceBusy}/> }>
    {renderDelete?.(state.busy || state.preparing || state.finished || voiceBusy || insightEditing)}
    {latestMe && <TripBubble item={latestMe} media={media} name={name}/>}
    <View key={`${history.length}:${hasReply}:${showingCurrent}`} testID="trip-talk-current" style={{ gap: 16 }} onLayout={event => { replyLayout.current = event.nativeEvent.layout; if (revealPending.current) { revealPending.current = false; requestAnimationFrame(() => revealReply()); } }}>
      {state.preparing && <PhotoPreparation name={name} media={media} progress={state.prepProgress} />}
      {replies.map((item, index) => item.kind === 'insight' ? <View key={item.id} style={{gap:18}}>{renderInsight ? renderInsight(item,state.busy || state.finished || state.needsReload,(reaction,words) => void session.react(item.id,reaction,words)) : <InsightCard plain item={item} onEditingChange={setInsightEditing} disabled={state.busy || state.finished || state.needsReload} onReact={(reaction,words) => void session.react(item.id,reaction,words)} />}</View> : <TalkCard key={`c${history.length + index}`} item={item} media={media} name={name} choosing={asksPick && index === replies.length - 1} choices={!disabled && !voiceBusy && !state.hasInput && !state.draft && index === replies.length - 1 ? chatContent(item.text, media.length).choices : []} choose={(text) => session.setInput(text)} />)}
      {!!state.draft && <TalkCard item={{kind:'memoreat',text:state.draft}} media={media} name={name} choices={[]} choose={() => {}} />}
      {state.busy && !state.draft && <TripTalkWaiting name={name} slow={state.slow} />}
      {asksPick && <PhotoPicker media={media} disabled={state.busy || voiceBusy} selected={state.selectedPhoto} pick={session.selectPhoto} />}
    </View>
    <ErrorLine>{state.error}</ErrorLine>{state.error && <Button secondary busy={state.busy} onPress={() => void session.reload()}>もう一度、確かめる</Button>}
    <ConversationThread items={state.items} media={media}/>
    {/* いま読む返事のあとに置き、過去の会話を開いている間は自動で移動しない。 */}
    <TalkDetails items={history} media={media} name={name} guide={!state.preparing && !state.finished && state.items.filter(item => item.kind === 'me').length < 2}/>
    {!state.finished && state.items.filter(item=>item.kind==='me').length<2 && <PendingQuestion api={api} userId={userId} pageId={pageId}/>}
  </TripTalkScreen>;
}
const styles = StyleSheet.create({
  attachment: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 6, borderWidth: 1, borderColor: c.line, borderRadius: 8, backgroundColor: c.surface },
  tripMe: { alignSelf: 'flex-end', maxWidth: '88%', padding: 12, gap: 4, borderRadius: 14, borderTopRightRadius: 4, backgroundColor: tc.me },
  tripReply: { alignSelf: 'stretch', marginRight: 16, padding: 12, gap: 8, borderWidth: 1, borderColor: c.line, borderRadius: 14, borderTopLeftRadius: 4, backgroundColor: c.surface },
  tripPhoto: { width: 144, height: 108, borderRadius: 8, overflow: 'hidden' },
  label:{fontSize:12,lineHeight:20.4,color:t.color.muted,marginBottom:6},words:{fontSize:15,lineHeight:26.25},me:{minHeight:72,marginLeft:32,paddingVertical:10,paddingHorizontal:14,borderWidth:1,borderColor:'#fc1a1c44',borderTopLeftRadius:17,borderTopRightRadius:7,borderBottomRightRadius:10,borderBottomLeftRadius:17,backgroundColor:'#fff',boxShadow:'0 4px 0 #f1e9de'},
  photo:{width:168,aspectRatio:4/3,marginBottom:10,borderWidth:4,borderColor:'#fff',borderRadius:8,overflow:'hidden',boxShadow:'0 4px 0 #f1e9de'},picks:{flexDirection:'row',flexWrap:'wrap',gap:8},pick:{borderWidth:2,borderColor:'#fff',borderRadius:10,backgroundColor:c.surface,overflow:'hidden',boxShadow:'0 2px 8px #332d2b1f'},
  card:{gap:10,padding:16,borderWidth:1.5,borderColor:t.color.gold,borderRadius:18,backgroundColor:'#fffdf7'},cardPhoto:{alignSelf:'stretch',borderRadius:12,overflow:'hidden',borderWidth:4,borderColor:'#fff'},cardWords:{fontSize:18,lineHeight:30},
  choices:{flexDirection:'row',flexWrap:'wrap',gap:8},choice:{minHeight:44,justifyContent:'center',paddingHorizontal:14,borderRadius:22,borderWidth:1.5,borderColor:c.input,backgroundColor:c.surface},
  historyToggle:{minHeight:44,justifyContent:'center',alignItems:'center',borderRadius:12,borderWidth:1,borderStyle:'dashed',borderColor:t.color.line},
  voice:{flex:1.4,minHeight:52,borderRadius:26,alignItems:'center',justifyContent:'center',backgroundColor:t.color.action},voiceOn:{backgroundColor:'#fff',borderWidth:2,borderColor:t.color.action},voiceQuiet:{backgroundColor:'#fff',borderWidth:1.5,borderColor:t.color.action},
  thinking:{height:31,flexDirection:'row',gap:7,alignItems:'center',justifyContent:'center'},dot:{width:6,height:6,borderRadius:3,backgroundColor:t.color.action},
  composer:{flexDirection:'row',alignItems:'flex-end',gap:6,padding:6,borderWidth:1.5,borderColor:t.color.input,borderRadius:13,backgroundColor:'#fff'},input:{flex:1,minHeight:46,maxHeight:128,paddingVertical:10,paddingHorizontal:8,fontSize:15,lineHeight:24,fontFamily:t.font.ja,color:t.color.ink,textAlignVertical:'top'},send:{width:84,minHeight:48,padding:8,borderRadius:9,backgroundColor:t.color.action,alignItems:'center',justifyContent:'center'},
});
