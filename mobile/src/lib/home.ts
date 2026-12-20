import { ApiError, type CallApi } from './api';
import { parseKizuki, type KizukiHome } from './talk';

// memoryId・boundAtは未配信なら不明。ページIDや旅の日付で代用しない。
export type HomePage = { id: string; position: number; title: string | null; placeName: string | null; status: string | null; renderStatus?: string | null; photo: string | null; startDate: string | null; endDate: string | null; lat: number | null; lng: number | null; memoryId?: string | null; boundAt?: string | null };
// title未配信の旧APIも、名前をまだ決めていない本として読める。
export type HomeBook = { id: string; title?: string | null; volume: number; pages: HomePage[] };
export type HomeReflection = { tendencies: { text: string; trips: string[] }[]; changes: string[]; trips: { id: string; title: string; startDate: string | null; text: string; reaction: 'yes' | 'partly'; revised: boolean }[] };
export type HomeData = { bookCount: number; books: HomeBook[]; reflection: HomeReflection | null; remoriName: string | null; selfName?: string | null; kizuki?: KizukiHome | null; bookSummary?: { volume: number; text: string | null } | null };
export type HomePlace = { id: string; name: string; lat: number; lng: number; trips: HomePage[] };
const unreadable = () => new ApiError('きみの思い出を、いまは読み込めなかったよ。もう一度、確かめてみよう。', 502);
function record(value: unknown): Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value)) throw unreadable(); return value as Record<string, unknown>; }
function list(value: unknown): unknown[] { if (!Array.isArray(value)) throw unreadable(); return value; }
function string(value: unknown): string { if (typeof value !== 'string') throw unreadable(); return value; }
function nullable(value: unknown) { return value === null ? null : string(value); }
function integer(value: unknown, min = 0): number { if (!Number.isSafeInteger(value) || (value as number) < min) throw unreadable(); return value as number; }
function coordinate(value: unknown, limit: number): number | null { return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit ? value : null; }
// 許された目次・振り返りの項目だけを受け取り、会話・引用・動画URLは保持しない。
export function parseHome(value: unknown): HomeData {
  const data = record(value);
  const books = list(data.books).map((value) => {
    const b = record(value);
    return { id: string(b.id), title: b.title === undefined ? null : nullable(b.title), volume: integer(b.volume, 1), pages: list(b.pages).map((value) => {
      const p = record(value);
      return { id: string(p.id), position: integer(p.position, 1), title: nullable(p.title), placeName: nullable(p.placeName), status: nullable(p.status), photo: nullable(p.photo), startDate: nullable(p.startDate), endDate: nullable(p.endDate), lat: coordinate(p.lat, 90), lng: coordinate(p.lng, 180),
        ...(p.renderStatus !== undefined ? { renderStatus: typeof p.renderStatus === 'string' && ['queued', 'rendering', 'done', 'failed'].includes(p.renderStatus) ? p.renderStatus : null } : {}),
        ...(p.memoryId !== undefined || p.boundAt !== undefined ? {
          memoryId: typeof p.memoryId === 'string' ? p.memoryId : null,
          boundAt: typeof p.boundAt === 'string' ? p.boundAt : null,
        } : {}) };
    }).sort((a, b) => a.position - b.position) };
  }).sort((a, b) => a.volume - b.volume);
  const bookCount = integer(data.bookCount);
  if (bookCount !== books.length) throw unreadable();
  let reflection: HomeReflection | null = null;
  if (data.reflection !== null) {
    const r = record(data.reflection);
    reflection = { tendencies: list(r.tendencies).map((value) => { const t = record(value); return { text: string(t.text), trips: list(t.trips).map(string) }; }), changes: list(r.changes).map(string), trips: list(r.trips).map((value) => {
      const t = record(value);
      if ((t.reaction !== 'yes' && t.reaction !== 'partly') || typeof t.revised !== 'boolean') throw unreadable();
      return { id: string(t.id), title: string(t.title), startDate: nullable(t.startDate), text: t.revised ? '' : string(t.text), reaction: t.reaction as 'yes' | 'partly', revised: t.revised };
    }).sort((a, b) => (a.startDate ?? '9999').localeCompare(b.startDate ?? '9999') || a.id.localeCompare(b.id)) };
  }
  const rawSummary = data.bookSummary == null ? null : record(data.bookSummary);
  const bookSummary = rawSummary ? { volume: integer(rawSummary.volume, 1), text: nullable(rawSummary.text) } : null;
  if (bookSummary?.text && bookSummary.text.length > 900) throw unreadable();
  return { bookCount, books, reflection, remoriName: nullable(data.remoriName), selfName: data.selfName === undefined ? undefined : nullable(data.selfName), kizuki: parseKizuki(data.kizuki), bookSummary };
}
export async function loadHome(api: CallApi, proof: string, signal?: AbortSignal) { return parseHome(await api<unknown>('/api/home', { proof, signal })); }
// 答えの更新APIは写真を再発行しない。同じ旅の読めている写真だけを引き継ぐ。
export function keepThreadPhotos(previous: KizukiHome | null | undefined, next: KizukiHome): KizukiHome {
  return { ...next, ...(next.thread ? { thread: next.thread.map(trip => ({ ...trip, photo: trip.heavy ? null : trip.photo ?? previous?.thread?.find(old => old.id === trip.id)?.photo ?? null })) } : {}) };
}
export function homeTrips(books: HomeBook[]) { return books.flatMap((b) => b.pages).filter((p) => p.status !== null); }
export function boundMemoryCount(books: HomeBook[]) { return homeTrips(books).filter(page => page.status === 'served').length; }
export function memoryContinuation(page: Pick<HomePage, 'status' | 'renderStatus'>) {
  if (page.status === 'registered' || page.status === 'collecting') return '思い出の準備をつづける';
  if (page.status === 'cooking') return '話のつづきへ';
  if (page.renderStatus === 'queued' || page.renderStatus === 'rendering') return '動画の進み具合を見る';
  if (page.renderStatus === 'failed') return '動画をつくり直す';
  if (page.renderStatus === 'done') return '動画を見て、結ぶ';
  // 旧APIは動画の状態を送らない。完成したとも、言葉を確認していないとも決めつけない。
  return '言葉と動画のつづきへ';
}
// 表示だけを日付順にする。ページの番号・所属する本は書き換えない。
export function chronologicalTrips(pages: HomePage[]) {
  return [...pages].filter(page => page.status !== null).sort((a, b) => (a.startDate || '9999').localeCompare(b.startDate || '9999') || a.position - b.position || a.id.localeCompare(b.id));
}
export function groupPlaces(books: HomeBook[]): HomePlace[] {
  const places = new Map<string, HomePlace>();
  for (const trip of homeTrips(books)) {
    if (trip.lat === null || trip.lng === null) continue;
    // ウェブと同じく地名でまとめ、地名がない場合だけ座標でまとめる。
    const name = trip.placeName?.trim();
    const id = name ? `name:${name}` : `point:${trip.lat},${trip.lng}`;
    const existing = places.get(id);
    if (existing) existing.trips.push(trip);
    else places.set(id, { id, name: name || '思い出の場所', lat: trip.lat, lng: trip.lng, trips: [trip] });
  }
  return [...places.values()];
}
export const reflectionUnavailable = 'いまは、覚えていることを読み込めなかったよ。時間をおいて、もう一度開いてね。';
export function emptyReflection(tripCount: number) { return tripCount < 2 ? '思い出が2つになると、くり返し出てくることが見えてくるよ。' : '思い出を振り返って、きみが確かめたことから、くり返し出てくることを見つけていくよ。'; }
export function homeSummary(data: HomeData) {
  const trips = homeTrips(data.books);
  // 傾向そのものに日時がないため、根拠の旅の日付が新しいものを選ぶ。同日はAPIの後の項目。
  const newest = data.reflection?.tendencies.map((t, index) => ({ ...t, index, date: trips.filter((p) => p.title && t.trips.includes(p.title)).map((p) => p.startDate ?? '').sort().at(-1) ?? '' })).sort((a, b) => b.date.localeCompare(a.date) || b.index - a.index)[0];
  return { tripCount: trips.length, greeting: trips.length ? `きみの思い出は、${trips.length}つになったよ。` : '最初の思い出は、アプリから登録しよう。', shelf: data.books.length >= 2, tendency: newest, reflectionText: newest?.text ?? (data.reflection ? emptyReflection(trips.length) : reflectionUnavailable), places: groupPlaces(data.books) };
}
export function volumeName(volume: number) { return ['一冊目', '二冊目', '三冊目', '四冊目', '五冊目', '六冊目'][volume - 1] ?? `${volume}冊目`; }
export function tripName(page: HomePage) { return page.title || (page.placeName ? `${page.placeName}の思い出` : '思い出'); }
export function tripDates(page: Pick<HomePage, 'startDate' | 'endDate'>) { const dot = (s: string) => s.replaceAll('-', '.'); return page.startDate ? dot(page.startDate) + (page.endDate && page.endDate !== page.startDate ? `〜${dot(page.endDate)}` : '') : ''; }
