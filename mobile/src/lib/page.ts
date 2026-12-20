import type { ChatItem } from './chat';
import Graphemer from 'graphemer';
import { ApiError, type CallApi } from './api';

export type Memory = {
  title: string | null; start_date: string | null; end_date: string | null;
  companions: 'solo' | 'friends' | 'family' | 'partner' | 'other' | null;
  companions_note: string | null; place_name: string | null;
  place_lat: number | null; place_lng: number | null;
  mode: 'short' | 'long' | null;
  status: 'registered' | 'collecting' | 'cooking' | 'simmering' | 'served';
};
export type Media = { id: string; kind: 'photo' | 'video'; url: string; takenAt: string | null; durationSec: number | null };
// 話したあとの「この旅のページ」（サーバーの page-content.ts の TripSummary と同じ形）
export type TripSummary = { peakMediaId: string | null; peakWords: string; self: { label: string; reaction: 'yes' | 'partly' | 'no' | null; words: string } | null; keep: string };
export type OwnerPage = { wordReview?: import('./word-review').WordReview | null; state: 'owner'; page: { id: string; position: number | null }; remoriName: string | null; memory: Memory | null; media: Media[]; chat: ChatItem[]; video: { status: string; url: string | null; progress?: number | null; startedAt?: string | null } | null; quote: string | null; summary?: TripSummary | null; revisit?: import('./revisit').RevisitAnswer | null };
export type PageView = OwnerPage | { state: 'unlinked' | 'needsCode'; firstBook?: boolean } | { state: 'otherOwner' | 'loosePage' };
export function destination(view: PageView) {
  if (view.state !== 'owner') return view.state;
  if (view.remoriName === null) return 'name';
  if (view.memory === null) return 'register';
  if (view.memory.status === 'registered') return 'wait';
  if (view.memory.status === 'collecting') return 'collect';
  return 'later';
}
export async function readPage(api: CallApi, id: string, signal?: AbortSignal) {
  const view = await api<PageView>(`/api/p/${id}/view`, { signal });
  if (!['owner', 'unlinked', 'needsCode', 'otherOwner', 'loosePage'].includes(view.state)) throw new ApiError('本を、いまは確かめられないよ。もう一度、試してみよう。', 502);
  return view;
}
export const linkPage = (api: CallApi, id: string, code: string | null) => api(`/api/p/${id}/link`, { method: 'POST', body: { code: code?.trim() ?? null } });
export const attachPage = (api: CallApi, id: string) => api(`/api/p/${id}/attach`, { method: 'POST', body: {} });
export const nameRemori = (api: CallApi, name: string) => api('/api/owner/name', { method: 'POST', body: { name: name.trim() } });
export const changeStatus = (api: CallApi, id: string, to: 'collecting' | 'cooking') => api(`/api/p/${id}/status`, { method: 'POST', body: { to } });
export const tripTitle = (memory: Memory) => memory.title ?? `${memory.place_name ?? ''}の思い出`;
export const dotDate = (date: string | null) => date?.replaceAll('-', '.') ?? '';
export const pageLabel = (position: number | null) => position ? `${String(position).padStart(2, '0')}ページ` : '思い出のページ';
export function nameError(name: string) {
  const trimmed = name.trim();
  // HermesにIntl.Segmenterがなくても、結合文字・家族の絵文字を1文字として数える。
  const length = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(trimmed)].length : new Graphemer().countGraphemes(trimmed);
  // サーバーと同じく、合成された絵文字も含めた内部の文字数を40までにする。
  return !length ? '呼んでほしい名前を入れてね。' : length > 12 || [...trimmed].length > 40 ? '12文字までの名前で、呼んでね。' : null;
}
