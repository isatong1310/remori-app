import { ApiError, type CallApi } from './api';
import { readPage, type Media, type OwnerPage } from './page';
import type { UploadProgress } from './waiting-progress';
export const MEDIA_LIMITS = { maxItems: 20, maxPhotos: 20, maxVideos: 3, maxVideoSeconds: 30, maxFileBytes: 50 * 1024 * 1024 };
export const MEDIA_TYPES: Record<string, { kind: 'photo' | 'video'; extension: string }> = {
  'image/jpeg': { kind: 'photo', extension: 'jpg' }, 'image/png': { kind: 'photo', extension: 'png' }, 'image/webp': { kind: 'photo', extension: 'webp' }, 'image/gif': { kind: 'photo', extension: 'gif' }, 'image/heic': { kind: 'photo', extension: 'heic' }, 'image/heif': { kind: 'photo', extension: 'heif' }, 'video/mp4': { kind: 'video', extension: 'mp4' }, 'video/quicktime': { kind: 'video', extension: 'mov' }, 'video/webm': { kind: 'video', extension: 'webm' },
};
export const unreadable = 'これは開けなかったよ。別の写真や動画で試してみてね。';
export type LocalMedia = { key: string; uri: string; name: string; contentType: string; size: number; kind: 'photo' | 'video'; takenAt: string | null; durationSec: number | null; upload?: { path: string; signedUrl: string; issuedAt: number }; attempted?: boolean; uploaded?: boolean; registered?: boolean };
export type Draft = { items: LocalMedia[]; order: string[] | null };
export const emptyDraft = (): Draft => ({ items: [], order: null });
export type CollectionItem = Media & { local?: LocalMedia };
export function validateFile(item: Pick<LocalMedia, 'contentType' | 'size' | 'durationSec'>) {
  const type = MEDIA_TYPES[item.contentType];
  if (!type || !Number.isFinite(item.size) || item.size <= 0) return unreadable;
  if (item.size > MEDIA_LIMITS.maxFileBytes) return type.kind === 'video' ? 'この動画は送れなかったので、写真アプリで少し短くして、もう一度選んでね。' : 'この写真は開けなかったよ。別の写真を選んでね。';
  if (type.kind === 'video') {
    if (item.durationSec == null || !Number.isFinite(item.durationSec) || item.durationSec <= 0) return unreadable;
    if (item.durationSec > 30) return '少し長いみたい。30秒以内の動画を選んでね。';
  }
  return null;
}
export function selectionError(items: { kind: 'photo' | 'video' }[]) {
  if (items.length > MEDIA_LIMITS.maxItems) return '写真と動画は、あわせて20までだよ';
  if (items.filter((x) => x.kind === 'video').length > 3) return '動画は3本までだよ';
  return null;
}
export function remainingMedia(items: { kind: 'photo' | 'video' }[]) {
  const photos = items.filter(item => item.kind === 'photo').length;
  const videos = items.length - photos;
  const total = Math.max(0, MEDIA_LIMITS.maxItems - items.length);
  return { photos, videos, photoSlots: total, videoSlots: Math.max(0, Math.min(total, MEDIA_LIMITS.maxVideos - videos)) };
}
// 上限を越えた分だけを外す。途中に動画が多くても、後ろの写真は受け取る。
export function acceptSelection<T extends { kind: 'photo' | 'video' }>(existing: { kind: 'photo' | 'video' }[], incoming: T[]) {
  const accepted: T[] = [], rejected: { item: T; reason: string }[] = [];
  for (const item of incoming) {
    const reason = selectionError([...existing, ...accepted, item]);
    if (reason) rejected.push({ item, reason }); else accepted.push(item);
  }
  return { accepted, rejected };
}
export function reorderItem<T>(items: T[], from: number, to: number) {
  const next = [...items];
  if (![from, to].every(index => Number.isInteger(index) && index >= 0 && index < items.length)) return next;
  const [item] = next.splice(from, 1); next.splice(to, 0, item); return next;
}
export class SelectionSendError extends Error {
  constructor(readonly failures: { key: string; reason: string }[]) {
    super(failures.map(({ reason }) => reason).join('\n'));
  }
}
export const mediaId = (item: LocalMedia) => item.upload?.path.split('/').at(-1)?.split('.')[0] ?? item.key;
export const chronological = <T extends { takenAt: string | null }>(items: T[]) => [...items].sort((a,b) => (a.takenAt ? Date.parse(a.takenAt) : Infinity) - (b.takenAt ? Date.parse(b.takenAt) : Infinity));
export function moveItem<T>(items: T[], from: number, step: -1 | 1) { const next = [...items], to = from + step; if (from < 0 || from >= items.length || to < 0 || to >= items.length) return next; [next[from],next[to]] = [next[to],next[from]]; return next; }
export function collectionItems(media: Media[], draft: Draft): CollectionItem[] {
  const localIds = new Set(draft.items.map(mediaId));
  const all: CollectionItem[] = [...media.filter((x) => !localIds.has(x.id)), ...draft.items.map((item) => ({ id:item.key, kind:item.kind, url:item.uri, takenAt:item.takenAt, durationSec:item.durationSec, local:item }))];
  if (draft.order) return [...all].sort((a,b) => {
    const rank = (x: CollectionItem) => { const index = draft.order!.findIndex((key) => key === x.id || key === (x.local && mediaId(x.local))); return index < 0 ? Infinity : index; };
    return rank(a) - rank(b);
  });
  return draft.items.length ? chronological(all) : all;
}
export type PutFile = (url: string, item: LocalMedia, signal: AbortSignal, progress?: (sent: number, total: number) => void) => Promise<void>;
// 保存したpathを再利用する。登録の返事だけ失われても同じメディアが二重にならない。
export async function sendSelection({ api, pageId, draft: initial, save, put, signal, now = Date.now, onProgress }: { api: CallApi; pageId: string; draft: Draft; save: (draft: Draft) => Promise<void>; put: PutFile; signal: AbortSignal; now?: () => number; onProgress?: (progress: UploadProgress) => void }): Promise<OwnerPage> {
  let draft = initial;
  const sent = initial.items.map(item => item.registered || item.uploaded ? item.size : 0);
  const totalBytes = initial.items.reduce((sum, item) => sum + item.size, 0);
  const report = (index: number, confirming = false, done = false) => {
    if (!signal.aborted && initial.items[index]) onProgress?.({ current: index + 1, total: initial.items.length, kind: initial.items[index].kind, ratio: done ? 1 : Math.min(.99, sent.reduce((a, b) => a + b, 0) / Math.max(1, totalBytes)), confirming });
  };
  const check = () => { if (signal.aborted) throw new DOMException('Aborted','AbortError'); };
  async function update(key: string, patch: Partial<LocalMedia>) { check(); draft = { ...draft, items:draft.items.map((item) => item.key === key ? {...item,...patch} : item) }; await save(draft); return draft.items.find((item) => item.key === key)!; }
  async function register(item: LocalMedia) { check(); await api(`/api/p/${pageId}/media`, { method:'POST', body:{items:[{path:item.upload!.path,kind:item.kind,takenAt:item.takenAt,durationSec:item.durationSec}]},signal }); }
  const failures: { key: string; reason: string }[] = [];
  for (const [index, pending] of draft.items.entries()) {
    check(); let item = pending;
    if (item.registered) continue;
    report(index);
    try {
    if (item.upload && item.attempted) {
      try { await register(item); await update(item.key,{registered:true}); sent[index] = item.size; report(index, true); continue; }
      catch (e) {
        // PUTの前後で電波が切れた場合だけ、Storage未到着を確かめて送る。
        if (!(e instanceof ApiError) || e.status !== 400 || e.message !== 'ファイルの情報がおかしいみたい' || item.uploaded) throw e;
      }
    }
    if (!item.upload || now() - item.upload.issuedAt > 110 * 60_000) {
      const result = await api<{uploads:{path:string;signedUrl:string}[]}>(`/api/p/${pageId}/uploads`, {method:'POST',body:{files:[{kind:item.kind,contentType:item.contentType,size:item.size}]},signal});
      const upload = result.uploads[0];
      if (!upload || !/^https:\/\//.test(upload.signedUrl)) throw new Error('アップロードの準備に失敗したよ');
      item = await update(item.key,{upload:{...upload,issuedAt:now()},attempted:false,uploaded:false});
    }
    item = await update(item.key,{attempted:true});
    await put(item.upload!.signedUrl,item,signal,(loaded,total) => {
      if (Number.isFinite(loaded) && total > 0 && Number.isFinite(total)) { sent[index] = item.size * Math.max(0, Math.min(1, loaded / total)); report(index); }
    });
    sent[index] = item.size; report(index, true);
    item = await update(item.key,{uploaded:true});
    await register(item); await update(item.key,{registered:true});
    } catch (error) {
      check();
      // 認証や旅の状態が変わった場合は止める。個別の通信失敗は後続を続ける。
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) throw error;
      const reason = error instanceof ApiError && error.status >= 400 && error.status < 500 ? error.message : '送れなかったよ。「もう一度、送る」で続けてね。';
      failures.push({ key: item.key, reason: `${index + 1}番目の${item.kind === 'photo' ? '写真' : '動画'}：${reason}` });
    }
  }
  if (failures.length) throw new SelectionSendError(failures);
  check(); const view = await readPage(api,pageId,signal);
  if (view.state !== 'owner' || view.memory?.status !== 'collecting') throw new Error('今は並びを変えられないよ');
  if (draft.items.some((item) => !view.media.some((m) => m.id === mediaId(item)))) throw new Error('写真を、いまは確かめられないよ。もう一度、試してみよう。');
  const ids = draft.order?.map((key) => { const item = draft.items.find((x) => x.key === key); return item ? mediaId(item) : key; });
  const order = ids ? [...ids.filter((id) => view.media.some((m) => m.id === id)), ...view.media.map((m) => m.id).filter((id) => !ids.includes(id))] : chronological(view.media).map((m) => m.id);
  if (order.length) await api(`/api/p/${pageId}/media`, { method:'PATCH',body:{order},signal });
  check(); await save(emptyDraft());
  report(initial.items.length - 1, true, true);
  return { ...view, media:order.map((id) => view.media.find((m) => m.id === id)!) };
}
