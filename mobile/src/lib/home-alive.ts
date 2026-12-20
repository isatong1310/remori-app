import type { KeyValueStore } from './chunk-storage';
import { homeTrips, type HomeBook, type HomeData } from './home';
import { availableDate } from './talk';

export const bookWindows = (book?: HomeBook) => Array.from({ length: 6 }, (_, index) =>
  book?.pages.find(page => page.position === index + 1 && page.status === 'served') ?? null);
export const boundCount = (data: HomeData) => homeTrips(data.books).filter(page => page.status === 'served').length;
export type Greeting = { heading: string; detail: string; key: string };
export type Milestone = { key: string; kind: 'first' | 'third' | 'book'; text: string };
type History = { visits: number; openedAt: number; previous: string; seen: string[] };
export type HomeVisit = { greeting: Greeting; milestone: Milestone | null };
const empty = (): History => ({ visits: 0, openedAt: 0, previous: '', seen: [] });
function parseHistory(raw: string | null): History {
  try {
    const h = JSON.parse(raw ?? 'null');
    if (h && Number.isSafeInteger(h.visits) && h.visits >= 0 && Number.isFinite(h.openedAt) && h.openedAt >= 0 && typeof h.previous === 'string' && Array.isArray(h.seen) && h.seen.every((v: unknown) => typeof v === 'string')) return h;
  } catch { /* 壊れた履歴は初回として扱う。 */ }
  return empty();
}
function calendarDay(timestamp: number) {
  const date = new Date(timestamp);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}
function latestMemory(records: { memoryId?: string | null; at?: string | null }[]): string | null {
  const dated = records.map(record => ({ memoryId: record.memoryId, time: Date.parse(record.at ?? '') }));
  // 日時が欠けたものを飛ばすと、それが最新だった場合に誤った旅を選んでしまう。
  if (!dated.length || dated.some(record => !record.memoryId?.trim() || !Number.isFinite(record.time))) return null;
  const latest = Math.max(...dated.map(record => record.time));
  const ids = new Set(dated.filter(record => record.time === latest).map(record => record.memoryId!));
  return ids.size === 1 ? [...ids][0] : null;
}
export function answeredOnLatestBoundTrip(data: HomeData): boolean {
  const answered = latestMemory((data.kizuki?.questions ?? []).filter(question => question.state === 'answered')
    .map(question => ({ memoryId: question.answeredMemoryId, at: question.answeredAt })));
  if (!answered) return false;
  const bound = latestMemory(homeTrips(data.books).filter(page => page.status === 'served')
    .map(page => ({ memoryId: page.memoryId, at: page.boundAt })));
  return answered === bound;
}
export function chooseGreeting(data: HomeData, previous = '', visits = 0, openedAt = 0, now = new Date(), milestoneText?: string): Greeting {
  const hour = now.getHours(), count = homeTrips(data.books).length;
  const time = hour >= 5 && hour < 11 ? 'おはよう' : hour >= 18 || hour < 5 ? 'おつかれさま' : 'おかえり';
  const headings = time === 'おかえり' ? [time] : [time, 'おかえり'];
  const details: [string, string][] = [];
  if (data.kizuki?.talk.state === 'ready') details.push(['talk', 'たとえ話、ひとつ聞いてくれる？']);
  if (answeredOnLatestBoundTrip(data)) details.push(['answered', 'この前の思い出で、持っていった問いに答えてくれたね。']);
  const days = openedAt > 0 ? Math.max(0, calendarDay(now.getTime()) - calendarDay(openedAt)) : 0;
  if (days > 0) details.push(['days', `前に開いてから、${days}日ぶりだね。`]);
  details.push(['trips', `きみの思い出は、${count}つになったよ。`]);
  const book = data.books.at(-1), remaining = book ? 6 - bookWindows(book).filter(Boolean).length : 0;
  if (remaining > 0) details.push(['pages', `あと${remaining}ページで、1冊になるよ。`]);
  // 本がない・完成済みでも、同日の再訪で同じ組み合わせを続けない。
  if (!days && openedAt > 0) details.push(['days', '前に開いてから、0日ぶりだね。']);
  const named = !!data.selfName?.trim() && visits % 3 === 2;
  const options = headings.flatMap(heading => details.map(([id, detail]) => ({
    heading: named ? `${heading}、${data.selfName!.trim()}。` : `${heading}。`, detail,
    key: `${heading}:${named ? 'name' : 'plain'}:${id}`,
  })));
  const candidates = options.filter(option => option.key !== previous);
  const distinct = candidates.filter(option => option.detail !== milestoneText);
  const pool = distinct.length ? distinct : candidates;
  return pool[visits % pool.length] ?? options[0];
}
export function touchFact(data: HomeData, index: number) {
  if (index % 2 === 1 && data.kizuki?.talk.state === 'waiting') return `次は${availableDate(data.kizuki.talk.availableAt)}に、たとえ話ができるよ`;
  return `きみの思い出を、${homeTrips(data.books).length}つ覚えてるよ`;
}
export function reachedMilestones(data: HomeData): Milestone[] {
  const count = boundCount(data), tripCount = homeTrips(data.books).length, result: Milestone[] = [];
  // 節目は結んだ数で判定し、文中の旅数はあいさつと同じ登録済み総数（準備中も含む）にそろえる。
  if (count >= 1) result.push({ key: 'first', kind: 'first', text: `きみの思い出は、${tripCount}つになったよ。` });
  if (count >= 3) result.push({ key: 'third', kind: 'third', text: `きみの思い出は、${tripCount}つになったよ。` });
  for (const book of data.books) if (bookWindows(book).every(Boolean)) result.push({ key: `book:${book.id}`, kind: 'book', text: '6つの思い出で、1冊になったね' });
  return result;
}

// 名前・写真・会話は残さず、組み合わせの記号と表示済みの節目だけをアカウント別に残す。
export class HomeVisits {
  private queues = new Map<string, Promise<unknown>>();
  private memory = new Map<string, History>();
  constructor(private readonly storage: KeyValueStore) {}
  open(userId: string, data: HomeData, now = new Date(), signal?: AbortSignal): Promise<HomeVisit | null> {
    const task = (this.queues.get(userId) ?? Promise.resolve()).then(async () => {
      if (signal?.aborted) return null;
      const key = `remori.home-visit.${userId}`;
      let old = this.memory.get(userId);
      if (!old) { try { old = parseHistory(await this.storage.getItem(key)); } catch { old = empty(); } }
      if (signal?.aborted) return null;
      const reached = reachedMilestones(data), unseen = reached.filter(item => !old!.seen.includes(item.key));
      // 間を空けて複数の節目を越えた場合は、いまの節目を一つだけ見せる。
      const milestone = unseen.at(-1) ?? null;
      const greeting = chooseGreeting(data, old.previous, old.visits, old.openedAt, now, milestone?.text);
      const next: History = { visits: old.visits + 1, openedAt: now.getTime(), previous: greeting.key, seen: [...new Set([...old.seen, ...reached.map(item => item.key)])] };
      try { await this.storage.setItem(key, JSON.stringify(next)); } catch { /* 保存不可でも、この起動中の連続表示を防ぐ。 */ }
      if (signal?.aborted) {
        try { await this.storage.setItem(key, JSON.stringify(old)); } catch { /* 端末の保存失敗では画面を止めない。 */ }
        return null;
      }
      this.memory.set(userId, next);
      return { greeting, milestone };
    });
    this.queues.set(userId, task);
    void task.finally(() => { if (this.queues.get(userId) === task) this.queues.delete(userId); });
    return task;
  }
}
