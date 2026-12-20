import test from 'node:test';
import assert from 'node:assert/strict';
import { HomeCache } from '../src/lib/home-cache';
import { keepThreadPhotos, parseHome } from '../src/lib/home';
import { parseStatus } from '../src/lib/status';

const home = parseHome({ bookCount: 0, books: [], reflection: null, remoriName: null });
const status = parseStatus({ ...home, hasRemori: true });
test('再マウントしても同じ本人の目次と期限内の振り返りを直ちに読める', () => {
  const cache = new HomeCache(() => 100), grant = { token: 'one', expires: 200 };
  cache.writeStatus('owner', status); cache.writeHome('owner', home, grant);
  assert.equal(cache.readStatus('owner'), status);
  assert.equal(cache.readHome('owner', grant), home);
});
test('期限切れ・しるしの変更・ロックで振り返りを捨て、目次は読める', () => {
  for (const next of [null, { token: 'two', expires: 200 }, { token: 'one', expires: 100 }]) {
    const cache = new HomeCache(() => 100);
    cache.writeStatus('owner', status); cache.writeHome('owner', home, { token: 'one', expires: 200 });
    assert.equal(cache.readHome('owner', next), null);
    assert.equal(cache.readStatus('owner'), status);
    assert.equal(cache.readHome('owner', { token: 'one', expires: 200 }), null);
  }
});
test('アカウント切替とログアウトで目次も消し、以前の本人へ戻しても復活しない', () => {
  const cache = new HomeCache(() => 100), grant = { token: 'one', expires: 200 };
  cache.writeStatus('owner', status); cache.writeHome('owner', home, grant);
  assert.equal(cache.readStatus('other'), null); assert.equal(cache.readHome('other', grant), null);
  assert.equal(cache.readStatus('owner'), null);
  cache.writeStatus('owner', status); cache.clear(); assert.equal(cache.readStatus('owner'), null);
});
test('糸の写真URLを旅IDに付けて読み、重い話と内部の保存先は画面へ渡さない', () => {
  const data = parseHome({ ...home, kizuki: { talk: { state: 'ready' }, questions: [], changes: [], thread: [
    { id: 'a', title: '同じ名前', date: '2026-10-01', photo: 'https://example.test/signed-a', storage_path: 'private-path' },
    { id: 'b', title: '同じ名前', date: '2026-10-01', heavy: true, photo: 'https://example.test/signed-b' },
  ] } });
  assert.equal(data.kizuki?.thread?.[0].photo, 'https://example.test/signed-a');
  assert.equal(data.kizuki?.thread?.[1].photo, null);
  assert.equal(JSON.stringify(data).includes('private-path'), false);
});
test('気づきに答えた後も同じ旅の写真は残し、別の旅と重い話へは引き継がない', () => {
  const previous = { talk: { state: 'ready' as const }, questions: [], changes: [], thread: [{ id: 'a', title: '同名', date: null, heavy: false, label: null, valued: null, change: null, photo: 'https://example.test/a' }] };
  const next = { ...previous, thread: [{ ...previous.thread[0], photo: undefined }, { ...previous.thread[0], id: 'b', photo: undefined }] };
  assert.deepEqual(keepThreadPhotos(previous, next).thread?.map(trip => trip.photo), ['https://example.test/a', null]);
  assert.equal(keepThreadPhotos(previous, { ...next, thread: [{ ...next.thread[0], heavy: true }] }).thread?.[0].photo, null);
});
