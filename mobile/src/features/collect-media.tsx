import { PendingQuestion } from './pending-question';
import { feedback } from '../lib/feedback';
import { LoadingGate } from '../components/loading';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { RemoriActor } from '../components/remori-actor';
import { Button, ErrorLine, Heading, Note, Screen, Steps, Text, TextButton } from '../components/journey-ui';
import { type CallApi } from '../lib/api';
import { changeStatus, dotDate, tripTitle, type Media, type Memory } from '../lib/page';
import { collectionItems, emptyDraft, mediaId, reorderItem, acceptSelection, remainingMedia, sendSelection, SelectionSendError, type Draft } from '../lib/collection';
import { MediaOrderGrid } from '../components/media-order-grid';
import { DeleteTrip } from './delete-trip';
import { createMediaDevice } from '../lib/media-device';
import type { MediaDevice } from '../lib/media-device-types';
import { usePageAction } from '../lib/use-action';
import { useTextLayout } from '../lib/text-layout';
import type { UploadProgress } from '../lib/waiting-progress';
import { WaitingProgress } from '../components/waiting-progress';

export function CollectMedia({ api, pageId, userId, memory, media, edit, refresh, device: supplied, beforeTalk, deleted }: { api: CallApi; pageId:string; userId:string; memory:Memory; media:Media[]; edit:() => void; refresh:() => Promise<void>; device?:MediaDevice; beforeTalk?: () => Promise<void>; deleted?: () => void }) {
  const { largeText } = useTextLayout();
  const device = useMemo(() => supplied ?? createMediaDevice(userId,pageId),[supplied,userId,pageId]);
  const [draft,setDraft] = useState<Draft>(emptyDraft), [server,setServer] = useState(media);
  const [ready,setReady] = useState(false), [dragging,setDragging] = useState(false), [messages,setMessages] = useState<string[]>([]);
  const [loadError, setLoadError] = useState(false), [loadAttempt, setLoadAttempt] = useState(0);
  const draftRef = useRef(draft), alive = useRef(true), controller = useRef<AbortController | null>(null);
  const action = usePageAction();
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  useEffect(() => {
    alive.current = true;
    let current = true;
    device.load().then((loaded) => { if (current) { draftRef.current = loaded; setDraft(loaded); setReady(true); } }).catch(() => { if (current) setLoadError(true); });
    return () => { current = false; alive.current = false; controller.current?.abort(); };
  },[device, loadAttempt]);
  const items = collectionItems(server,draft), busy = action.busy || !ready;
  const counts = remainingMedia(items);
  async function save(next:Draft) {
    draftRef.current = next;
    if (alive.current) setDraft(next);
    await device.save(next);
  }
  async function send(next = draftRef.current) {
    if (!alive.current) return;
    const abort = new AbortController(); controller.current = abort;
    const sendingFiles = next.items.some(item => !item.registered);
    if (sendingFiles) feedback('send');
    try {
      const result = await sendSelection({api,pageId,draft:next,save,put:device.put,signal:abort.signal,onProgress: value => { if (alive.current) setProgress(value); }});
      if (alive.current) setServer(result.media);
      if (alive.current && sendingFiles) feedback('uploaded');
      // 最後の並べかえまで成功してから、端末の送信待ちコピーを消す。
      await device.discard(next.items);
    } catch (error) {
      if (error instanceof SelectionSendError) {
        const current = collectionItems(server, draftRef.current);
        throw new Error(error.failures.map(failure => {
          const index = current.findIndex(item => item.local?.key === failure.key);
          return failure.reason.replace(/^\d+番目/, `${index + 1}番目`);
        }).join('\n'));
      }
      throw error;
    } finally { if (controller.current === abort) controller.current = null; if (alive.current) setProgress(null); }
  }
  async function pick(kind: 'photo' | 'video') {
    setMessages([]);
    const result = await device.pick(items,memory,kind);
    if (!alive.current) { await device.discard(result.items); return; }
    setMessages(result.messages);
    if (!result.items.length) return;
    feedback('select');
    const { accepted, rejected } = acceptSelection(items, result.items);
    if (rejected.length) { setMessages([...result.messages, ...rejected.map(({item, reason}) => item.name + '：' + reason)]); await device.discard(rejected.map(value => value.item)); }
    if (!accepted.length) return;
    const next = { items: [...draftRef.current.items, ...accepted], order: draftRef.current.order ? [...draftRef.current.order, ...accepted.map(item => item.key)] : null };
    await save(next); if (alive.current) await send(next);
  }
  async function move(from:number, to:number) {
    const next = { ...draftRef.current, order:reorderItem(items,from,to).map((x) => x.id) };
    await save(next); await send(next);
  }
  async function remove(id:string) {
    const item = items.find((x) => x.id === id)!;
    // 返事を失った登録も同じIDで消せる。元の端末写真は消さない。
    if (!item.local || item.local.upload) await api(`/api/p/${pageId}/media`,{method:'DELETE',body:{id:item.local ? mediaId(item.local) : item.id}});
    const next = {items:draftRef.current.items.filter((x) => x.key !== id),order:draftRef.current.order?.filter((key) => key !== id) ?? null};
    await save(next); setServer((all) => all.filter((x) => x.id !== (item.local ? mediaId(item.local) : id)));
    if (item.local) await device.discard([item.local]);
  }
  async function talk() {
    if (draftRef.current.items.length || draftRef.current.order) await send();
    if (beforeTalk) await beforeTalk(); else { await changeStatus(api,pageId,'cooking'); await refresh(); }
  }
  if (loadError) return <Screen title={tripTitle(memory)} subtitle={dotDate(memory.start_date)} footer={<Button onPress={() => { setLoadError(false); setLoadAttempt(value => value + 1); }}>もう一度、確かめる</Button>}>
    <Heading>写真を、開けなかったよ。</Heading>
    <Text>もう一度試すか、本棚から開き直してね。</Text>
  </Screen>;
  return <LoadingGate loading={!ready} shape="media" book={false}><Screen scrollEnabled={!dragging} blockBack={action.busy} title={tripTitle(memory)} subtitle={dotDate(memory.start_date)} footer={<Button disabled={busy || dragging || !items.length} onPress={() => void action.run(talk)}>{!items.length ? '写真・動画を選んでね' : `選んだ ${items.length} こで、話す`}</Button>}>
    <Steps current={0} />
    <Heading>{items.length ? 'この場面で、話そう。' : '写真と動画を、選ぼう。'}</Heading>
    {!!items.length && <MediaOrderGrid items={items} disabled={busy} largeText={largeText} move={(from,to) => void action.run(() => move(from,to))} remove={id => void action.run(() => remove(id))} onDragging={setDragging} />}
    <View style={{flexDirection:'row',alignItems:'center',gap:10}}>{!!items.length && <RemoriActor pose="normal" width={64} height={64} decorative />}<Text style={{flex:1,fontSize:12,lineHeight:20.4}}>{items.length ? '撮った順に並んでいるよ。長押しで並べ替え。タップすると「前へ」「後ろへ」でも動かせるよ。' : 'まずは1つからでも大丈夫。選んだ場面を見ながら、話そう。'}</Text></View>
    <View style={{gap:8}}>
      <Button secondary disabled={busy || dragging || !counts.photoSlots} onPress={() => void action.run(() => pick('photo'))}>{`写真を選ぶ　あと${counts.photoSlots}枚`}</Button>
      <Button secondary disabled={busy || dragging || !counts.videoSlots} onPress={() => void action.run(() => pick('video'))}>{`動画を選ぶ　あと${counts.videoSlots}本`}</Button>
      <Note>{`写真${counts.photos}枚・動画${counts.videos}本 ／ あわせて20まで\n動画は3本・1本30秒まで。`}</Note>
      {!counts.videos && <Note>動画があれば、動きや撮ったときの音も残せるよ。</Note>}
      {progress ? <WaitingProgress ratio={progress.ratio} label={`${progress.total}こ中 ${progress.current}こ目の${progress.kind === 'photo' ? '写真' : '動画'}を送っているよ`} detail={progress.confirming ? '届いたものを、確かめているよ。' : '写真と動画を送っている間は、この画面で待っていてね。'} /> : action.busy && <Note>選んだものを、ひらいているよ…</Note>}
    </View>

    <PendingQuestion api={api} userId={userId} pageId={pageId}/>
    {messages.map((m) => <ErrorLine key={m}>{m}</ErrorLine>)}<ErrorLine>{action.error}</ErrorLine>
    {!action.busy && (draft.items.length > 0 || draft.order) && <Button secondary disabled={!ready || dragging} onPress={() => void action.run(() => send())}>もう一度、送る</Button>}
    <TextButton disabled={busy || dragging} onPress={edit}>思い出の情報を直す</TextButton>
    <DeleteTrip api={api} reference={pageId} userId={userId} title={tripTitle(memory)} disabled={busy || dragging} done={deleted ?? refresh} />
  </Screen></LoadingGate>;
}
