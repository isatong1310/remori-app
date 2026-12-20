import { homeTrips, type HomeData, type HomePage } from './home';
import { ApiError, type CallApi, networkMessage } from './api';
import type { TagTarget } from './tag-url';

export type RelinkTrip = Pick<HomePage, 'id' | 'title' | 'photo' | 'startDate' | 'endDate' | 'placeName'>;
// 目次だけを持つ。空ページや動画・会話・振り返りは、この流れに持ち込まない。
export function relinkTrips(data: HomeData): RelinkTrip[] {
  return homeTrips(data.books).map(({ id, title, photo, startDate, endDate, placeName }) => ({ id, title, photo, startDate, endDate, placeName }));
}
export function relinkTitle(trip: RelinkTrip) { return trip.title || (trip.placeName ? `${trip.placeName}の思い出` : '思い出'); }
export function relinkDates(trip: RelinkTrip) {
  if (!trip.startDate) return '';
  const start = trip.startDate.replaceAll('-', '.');
  if (!trip.endDate || trip.endDate === trip.startDate) return start;
  const end = trip.endDate.slice(0,4) === trip.startDate.slice(0,4) ? trip.endDate.slice(5) : trip.endDate;
  return `${start} – ${end.replaceAll('-', '.')}`;
}
export function markRelinked(completed: ReadonlySet<string>, id: string) { return new Set([...completed, id]); }

export type RelinkResult = { ok: true; title: string | null; position: number | null };
export function newPageId(target: TagTarget, fromPageId: string) {
  if (target.kind !== 'page') throw new ApiError('新しい本のページに、タッチしてね。', 400);
  if (target.id === fromPageId) throw new ApiError('同じページだよ。新しいページにタッチしてね。', 400);
  return target.id;
}
export function relinkFailure(error: unknown) {
  const code = error instanceof ApiError ? error.code : undefined;
  const action = code === 'NOT_OPENED' ? 'home' : code === 'SIGNED_OUT' || (error instanceof ApiError && error.status === 401) ? 'login' : ['PAGE_USED', 'OTHER_OWNER', 'UNLINKED', 'NO_ROOM', 'MISSING'].includes(code ?? '') ? 'scan' : 'retry';
  return { action, message: error instanceof Error ? error.message : networkMessage } as const;
}
function parseResult(value: unknown): RelinkResult {
  if (!value || typeof value !== 'object' || !('ok' in value) || value.ok !== true || !('title' in value) || !(value.title === null || typeof value.title === 'string') || !('position' in value) || !(value.position === null || (typeof value.position === 'number' && Number.isSafeInteger(value.position) && value.position >= 1))) throw new ApiError('つなぎ直せたか、確かめられなかったよ。ホームから、もう一度確かめてね。', 502);
  return value as RelinkResult;
}
// Reactの再描画前に来る連打も止める。成功した元ページはこの流れでは再送しない。
export class RelinkSubmission {
  private pending = false;
  private completed = new Set<string>();
  constructor(private readonly api: CallApi, private readonly readProof: () => string | null) {}
  async submit(fromPageId: string, toPageId: string, signal: AbortSignal) {
    if (this.pending || this.completed.has(fromPageId) || signal.aborted) return;
    this.pending = true;
    try {
      const proof = this.readProof();
      if (!proof) throw new ApiError('REMORIの底に、もう一度タッチしてね。', 403, 'NOT_OPENED');
      newPageId({ kind: 'page', id: toPageId }, fromPageId);
      const value = parseResult(await this.api<unknown>('/api/relink', { method: 'POST', body: { fromPageId, toPageId }, proof, signal }));
      if (signal.aborted) return;
      if (this.readProof() !== proof) throw new ApiError('REMORIの底に、もう一度タッチしてね。', 403, 'NOT_OPENED');
      this.completed = markRelinked(this.completed, fromPageId);
      return value;
    } finally { this.pending = false; }
  }
}
