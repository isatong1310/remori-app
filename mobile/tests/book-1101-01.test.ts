import test from 'node:test';
import assert from 'node:assert/strict';
import { BOOK_LEAVES, bookOrigin, clampLeaf, finishTurn, shouldShowBookSkeleton, shouldStartTurn, tripOnLeaf, turnProgress } from '../src/lib/book-reader';
import type { HomeBook } from '../src/lib/home';
import { ApiError, type CallApi } from '../src/lib/api';
import { deleteTrip } from '../src/lib/delete-trip';

const book: HomeBook = { id: 'book', volume: 1, pages: [3, 1, 2].map(position => ({ id: `p${position}`, position, title: null, placeName: null, photo: null, status: position === 2 ? null : 'served', startDate: null, endDate: null, lat: null, lng: null })) };
test('表紙と目次のあとに登録順の旅、残りは6まで白紙。入力の並びは変えない', () => {
  assert.equal(BOOK_LEAVES, 8);
  assert.deepEqual(Array.from({ length: BOOK_LEAVES }, (_, i) => tripOnLeaf(book, i)?.id), [undefined, undefined, 'p1', 'p3', undefined, undefined, undefined, undefined]);
  assert.deepEqual(book.pages.map(p => p.position), [3, 1, 2]);
  assert.equal(clampLeaf(-1), 0); assert.equal(clampLeaf(8), 7);
});
test('横移動は幅に比例し、短い揺れと逆向きの指はめくりを確定しない', () => {
  assert.equal(turnProgress(-80, 320), .25);
  assert.equal(turnProgress(640, 320), 1);
  assert.equal(finishTurn(-40, 0, 320, 1), false);
  assert.equal(finishTurn(-80, 0, 320, 1), true);
  assert.equal(finishTurn(80, 0, 320, -1), true);
  assert.equal(finishTurn(80, .6, 320, 1), false);
  assert.equal(finishTurn(-16, -.6, 320, 1), true);
  assert.equal(finishTurn(-8, -.6, 320, 1), false);
  assert.equal(finishTurn(-16, -.6, 320, 1, 200), false);
});
test('読み込み済みの本には再取得中もスケルトンを出さず、失敗も待機扱いにしない', () => {
  assert.equal(shouldShowBookSkeleton(book, true), false);
  assert.equal(shouldShowBookSkeleton(book, false), false);
  assert.equal(shouldShowBookSkeleton(undefined, true), true);
  assert.equal(shouldShowBookSkeleton(undefined, false), false);
});
test('responderを得る前から開始位置を判定し、端の戻る・縦スクロール・境界を奪わない', () => {
  assert.equal(shouldStartTurn({ moveX: 260, dx: -20, dy: 1 }, 4, false), true);
  assert.equal(shouldStartTurn({ moveX: 35, dx: 20, dy: 1 }, 4, false), false);
  assert.equal(shouldStartTurn({ moveX: 260, dx: -20, dy: 30 }, 4, false), false);
  assert.equal(shouldStartTurn({ moveX: 260, dx: -20, dy: 1 }, 7, false), false);
  assert.equal(shouldStartTurn({ moveX: 260, dx: 20, dy: 1 }, 0, false), false);
  assert.equal(shouldStartTurn({ moveX: 260, dx: -20, dy: 1 }, 4, true), false);
});
test('棚の座標は押した本だけに適用し、直接開いた別の本を同じ棚位置から飛ばさない', () => {
  const origin = { bookId: 'one', x: 40, y: 250, width: 150, height: 108, complete: false };
  bookOrigin.set(origin); assert.deepEqual(bookOrigin.get('one'), origin); assert.equal(bookOrigin.get('two'), null);
});
test('結んだ旅に更新された409では端末コピーも遷移も消さない', async () => {
  let cleared = false;
  await assert.rejects(deleteTrip((async () => { throw new ApiError('結んだ旅は消せないよ。', 409); }) as CallApi, 'p1', { load: async () => ({ items: [], order: null }), save: async () => {}, discard: async () => {}, clear: async () => { cleared = true; } }));
  assert.equal(cleared, false);
});
test('削除成功後の端末片付け失敗は失敗として残し、MISSING再試行で片付けを完了する', async () => {
  let calls = 0, cleanup = 0;
  const api = (async () => { if (++calls > 1) throw new ApiError('ない', 404, 'MISSING'); return { ok: true }; }) as CallApi;
  const device = { load: async () => ({ items: [], order: null }), save: async () => {}, discard: async () => {}, clear: async () => { if (++cleanup === 1) throw Error('端末の片付け失敗'); } };
  await assert.rejects(deleteTrip(api, 'p1', device));
  await deleteTrip(api, 'p1', device);
  assert.equal(calls, 2); assert.equal(cleanup, 2);
});
