import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, calendarMonth, memoryBody, saveTrip, searchPlace, reversePlace, type TripInput } from '../src/lib/trip';
import type { CallApi } from '../src/lib/api';
const input: TripInput = { title: '', startDate: '2028-02-28', days: 3, companions: null, companionsNote: '前に書いたこと', placeName: ' 鎌倉 ', point: null };
test('昔の年月へ移動でき、存在しない月や不完全な年を別の日付に丸めない', () => {
  assert.deepEqual(calendarMonth('1996', '4'), { y: 1996, m: 3 });
  assert.deepEqual(calendarMonth(' １９８０ ', '０２'), { y: 1980, m: 1 });
  assert.deepEqual(calendarMonth('1000', '1'), { y: 1000, m: 0 });
  assert.deepEqual(calendarMonth('9999', '12'), { y: 9999, m: 11 });
  for (const [year, month] of [['', '4'], ['96', '4'], ['0096', '4'], ['1996', '0'], ['1996', '13'], ['1996', '2.5'], ['1996', '2e0'], ['19960', '1']]) assert.equal(calendarMonth(year, month), null, `${year}/${month}`);
});
test('月・年・うるう年を越えた旅の日付とウェブと同じ保存本文', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.deepEqual(memoryBody(input), { title: '鎌倉の思い出', startDate: '2028-02-28', endDate: '2028-03-01', companions: 'other', companionsNote: '前に書いたこと', placeName: '鎌倉', placeLat: null, placeLng: null });
  const long = memoryBody({ ...input, placeName: '🙂'.repeat(40) }); assert.ok(long.title.length <= 60); assert.ok(!/[\uD800-\uDBFF]の思い出$/.test(long.title));
});
test('旅の保存・探す・ピンの逆引きのAPI契約', async () => {
  const calls: unknown[] = []; const api = (async (path: string, options: unknown) => { calls.push([path, options]); return { ok:true }; }) as CallApi;
  await saveTrip(api, 'p1', input); await searchPlace(api, ' 鎌倉 & 海 '); await reversePlace(api, {lat:35.3,lng:139.5});
  assert.deepEqual(calls, [['/api/p/p1/memory',{method:'POST',body:memoryBody(input)}],['/api/geocode',{query:{q:'鎌倉 & 海'},signal:undefined}],['/api/geocode/reverse',{query:{lat:'35.3',lng:'139.5'},signal:undefined}]]);
});
