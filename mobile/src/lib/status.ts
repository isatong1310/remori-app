import { ApiError, type CallApi } from './api';
import { parseHome, type HomeBook } from './home';

// はじめの画面と「本」のタブが読むもの（REMORIの底にタッチしなくてよい・/api/owner/status）
export type OwnerStatus = { bookCount: number; books: HomeBook[]; remoriName: string | null; selfName: string | null; hasRemori: boolean; hasInsight?: boolean };
export function parseStatus(value: unknown): OwnerStatus {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError('いまは読み込めなかったよ。もう一度、確かめてみよう。', 502);
  const v = value as Record<string, unknown>;
  if (typeof v.hasRemori !== 'boolean') throw new ApiError('いまは読み込めなかったよ。もう一度、確かめてみよう。', 502);
  const home = parseHome({ bookCount: v.bookCount, books: v.books, reflection: null, remoriName: v.remoriName ?? null, selfName: v.selfName ?? null, kizuki: null });
  return { bookCount: home.bookCount, books: home.books, remoriName: home.remoriName, selfName: home.selfName ?? null, hasRemori: v.hasRemori, hasInsight: v.hasInsight === true };
}
export async function loadStatus(api: CallApi, signal?: AbortSignal) { return parseStatus(await api<unknown>('/api/owner/status', { signal })); }

// はじめにやること（買った日）：REMORIをつなぐ・本をつなぐ・最初の旅
export function firstSteps(s: OwnerStatus) {
  const tripStarted = s.books.some((b) => b.pages.some((p) => p.status !== null));
  return [
    { key: 'remori', done: s.hasRemori, title: 'REMORIをつなぐ', detail: 'REMORIの底（キノコのフタ）にスマホをかざすと、REMORIがきみのものになるよ。' },
    { key: 'trip', done: tripStarted, title: '最初の思い出を登録する', detail: '「ホーム」から、思い出の名前と日付を登録できるよ。' },
  ] as const;
}
export const firstStepsDone = (s: OwnerStatus) => firstSteps(s).every((step) => step.done);
