import type { HomeBook } from './home';
import { registeredTrips } from './shelf';

export const BOOK_LEAVES = 8;
export const clampLeaf = (index: number) => Math.max(0, Math.min(BOOK_LEAVES - 1, index));
export const tripOnLeaf = (book: HomeBook, index: number) => index >= 2 ? registeredTrips(book)[index - 2] : undefined;
export const shouldShowBookSkeleton = (book: HomeBook | undefined, loading: boolean) => !book && loading;
export const turnProgress = (dx: number, width: number) => Math.max(0, Math.min(1, Math.abs(dx) / Math.max(1, width)));
export const finishTurn = (dx: number, vx: number, width: number, direction: number, stoppedMs = 0) =>
  -dx * direction > width * .22 || (stoppedMs < 120 && -vx * direction > .5 && -dx * direction > 12);
// x0はresponderを得たあとに設定される。判定中は現在地と移動量から開始位置を求める。
export const shouldStartTurn = (g: { moveX: number; dx: number; dy: number }, index: number, busy: boolean) =>
  !busy && g.moveX - g.dx > 24 && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5 && clampLeaf(index + (g.dx < 0 ? 1 : -1)) !== index;

export type ShelfOrigin = { bookId: string; x: number; y: number; width: number; height: number; complete: boolean };
// 座標だけを保持する。旅の中身や認証情報は入れない。
let origin: ShelfOrigin | null = null;
export const bookOrigin = {
  set(value: ShelfOrigin) { origin = value; },
  get(bookId: string) { return origin?.bookId === bookId ? origin : null; },
};
