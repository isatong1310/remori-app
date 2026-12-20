import test from 'node:test';
import assert from 'node:assert/strict';
import { NEXT_BOOK_ID, registeredTrips, shelfBooks } from '../src/lib/shelf';
import type { HomeBook, HomePage } from '../src/lib/home';

const page = (position: number, status: string | null = 'served'): HomePage => ({ id: `p-${position}`, position, status, title: `旅${position}`, placeName: null, photo: null, startDate: `2026-01-${7 - position}`, endDate: null, lat: null, lng: null });
const book = (id: string, volume: number, count: number): HomeBook => ({ id, volume, title: `本${volume}`, pages: Array.from({ length: count }, (_, i) => page(i + 1)) });
test('旅ゼロは次に書く本を1冊だけ出す', () => {
  assert.deepEqual(shelfBooks([]).map(b => b.id), [NEXT_BOOK_ID]);
  assert.deepEqual(shelfBooks([book('one', 1, 0), book('two', 2, 0)]).map(b => b.id), ['one']);
});
test('1・3・6・7件の棚、完成本の次だけ空の本を出す', () => {
  for (const n of [1, 3]) assert.equal(shelfBooks([book('one', 1, n), book('unused', 2, 0)]).length, 1);
  assert.deepEqual(shelfBooks([book('one', 1, 6)]).map(b => b.id), ['one', NEXT_BOOK_ID]);
  assert.deepEqual(shelfBooks([book('one', 1, 6), book('two', 2, 1)]).map(b => b.id), ['one', 'two']);
});
test('目次と6つの窓は旅行日でなく登録ページ順。消した旅は出さない', () => {
  const b = { ...book('one', 1, 0), pages: [page(3), page(1), page(2, null)] };
  assert.deepEqual(registeredTrips(b).map(p => p.id), ['p-1', 'p-3']);
  assert.deepEqual(b.pages.map(p => p.id), ['p-3', 'p-1', 'p-2']);
});
