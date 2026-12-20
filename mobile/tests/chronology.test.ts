import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chronologicalTrips, type HomePage } from '../src/lib/home';
import { mediaDay } from '../src/lib/chronology';

test('旅は表示だけを日付順にし、元のページ番号・配列を変えず、不明な日は最後にする', () => {
  const page = (id: string, position: number, startDate: string | null, status: string | null = 'served'): HomePage => ({ id, position, startDate, endDate: null, status, title: id, photo: null, lat: null, lng: null, placeName: null });
  const pages = [page('autumn', 1, '2026-10-12'), page('unknown', 2, null), page('summer', 3, '2026-06-12'), page('same-day', 4, '2026-06-12'), page('empty', 5, null, null)];
  const snapshot = structuredClone(pages);
  assert.deepEqual(chronologicalTrips(pages).map(p => [p.id, p.position]), [['summer', 3], ['same-day', 4], ['autumn', 1], ['unknown', 2]]);
  assert.deepEqual(pages, snapshot);
});

test('撮影日の見出しは日本時間の境界・異なるオフセット・不明な日時を扱う', () => {
  assert.equal(mediaDay('2026-10-12T14:59:59Z'), '2026.10.12');
  assert.equal(mediaDay('2026-10-12T15:00:00Z'), '2026.10.13');
  assert.equal(mediaDay('2026-10-13T00:00:00+09:00'), '2026.10.13');
  for (const unknown of [null, '', 'not-a-date']) assert.equal(mediaDay(unknown), '撮影日がわからないもの');
});
