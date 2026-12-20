import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/lib/api';
import { bookTitle, bookTitleInput, normalizeBookTitle, updateBookTitle } from '../src/lib/book-title';
import { HomeCache } from '../src/lib/home-cache';
import { parseHome } from '../src/lib/home';
import { parseStatus } from '../src/lib/status';

const data = (title: string | null = null) => parseHome({ bookCount: 2, books: [{ id: 'one', title, volume: 1, pages: [] }, { id: 'two', title: '二冊の旅', volume: 2, pages: [] }], reflection: null, remoriName: null });
const setup = () => {
  const cache = new HomeCache(() => 100), grant = { token: 'opened', expires: 200 }, home = data();
  cache.writeStatus('owner', parseStatus({ ...home, hasRemori: true })); cache.writeHome('owner', home, grant);
  return { cache, grant, home };
};
test('未設定・旧APIは初期名、本人が決めた名前はそのまま読む', () => {
  assert.equal(bookTitle({}), '思い出の本'); assert.equal(bookTitle({ title: null }), '思い出の本');
  assert.equal(bookTitle(data('家族旅').books[0]), '家族旅');
  const old = data(); delete old.books[0].title;
  assert.equal(parseHome(old).books[0].title, null);
  assert.throws(() => parseHome({ ...old, books: [{ ...old.books[0], title: 12 }, old.books[1]] }));
});
test('改行・制御文字を除き、SQLと同じ12文字。空白の削除と初期名への戻し方', () => {
  assert.equal(bookTitleInput('家\n族\t旅\u0000\u2028\u202e'), '家族旅');
  assert.equal(bookTitleInput('😀'.repeat(13)), '😀'.repeat(12));
  assert.equal(bookTitleInput('旅'.repeat(13)), '旅'.repeat(12));
  assert.equal(bookTitleInput('\ud800'), '');
  assert.equal(normalizeBookTitle('　家族旅  '), '家族旅');
  assert.equal(normalizeBookTitle('　 '), null); assert.equal(normalizeBookTitle(''), null);
});
test('実APIクライアントはBearer・二段階認証・JSON PATCHを送り、解錠のしるしは不要', async () => {
  const session = { access_token: 'test-only', expires_at: 9999999999, user: { id: 'owner' }, twoStep: 'test-two-step' };
  const api = createApi({ base: 'http://localhost', auth: { getSession: async () => session, refreshSession: async () => session, unauthorized: async () => {} }, fetcher: async (url, init) => {
    assert.equal(String(url), 'http://localhost/api/books/one'); assert.equal(init?.method, 'PATCH');
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('authorization'), 'Bearer test-only'); assert.equal(headers.get('X-Remori-Auth'), 'test-two-step');
    assert.equal(headers.get('X-Remori-Open'), null); assert.equal(headers.get('content-type'), 'application/json');
    assert.deepEqual(JSON.parse(String(init?.body)), { title: null });
    return Response.json({ id: 'one', title: null });
  } });
  assert.equal(await updateBookTitle(api, 'one', null), null);
});
test('名前の更新は目次・振り返りの両キャッシュに反映し、別の本は変えない', () => {
  const { cache, grant } = setup();
  const finish = cache.beginBookTitle('owner', 'one', '家族旅');
  assert.equal(cache.readStatus('owner')?.books[0].title, '家族旅');
  assert.equal(cache.readHome('owner', grant)?.books[0].title, '家族旅');
  assert.equal(cache.readStatus('owner')?.books[1].title, '二冊の旅');
  assert.equal(finish('家族旅'), true);
  const reset = cache.beginBookTitle('owner', 'one', null); reset(null);
  assert.equal(cache.readStatus('owner')?.books[0].title, null);
});
test('変更前・送信中の古い読み込みでは名前を戻さず、成功後の新しいサーバー応答は使う', () => {
  const { cache, home } = setup();
  const before = cache.titleRevision('owner'), finish = cache.beginBookTitle('owner', 'one', '家族旅');
  const during = cache.titleRevision('owner');
  assert.equal(cache.mergeTitles('owner', home, before).books[0].title, '家族旅');
  assert.equal(cache.mergeTitles('owner', home, during).books[0].title, '家族旅');
  finish('家族旅');
  assert.equal(cache.mergeTitles('owner', home, before).books[0].title, '家族旅');
  assert.equal(cache.mergeTitles('owner', home, during).books[0].title, '家族旅');
  assert.equal(cache.mergeTitles('owner', data('ほかの端末'), cache.titleRevision('owner')).books[0].title, 'ほかの端末');
});
test('失敗で両キャッシュを元に戻し、失敗前の応答でも戻した名前を維持する', () => {
  const { cache, grant, home } = setup(), started = cache.titleRevision('owner');
  const finish = cache.beginBookTitle('owner', 'one', '家族旅'); finish(null);
  assert.equal(cache.readStatus('owner')?.books[0].title, null); assert.equal(cache.readHome('owner', grant)?.books[0].title, null);
  assert.equal(cache.mergeTitles('owner', home, started).books[0].title, null);
});
test('変更の完了が期限切れの振り返りやログアウト済みの本人を復活させない', () => {
  const { cache, grant } = setup();
  const finish = cache.beginBookTitle('owner', 'one', '家族旅');
  assert.equal(cache.readHome('owner', null), null); finish('家族旅');
  assert.equal(cache.readHome('owner', grant), null);
  const stale = cache.beginBookTitle('owner', 'one', '古い操作');
  cache.clear(); assert.equal(stale('古い操作'), false); assert.equal(cache.readStatus('owner'), null);
  const other = cache.beginBookTitle('owner', 'one', '前の人');
  cache.readStatus('other'); assert.equal(other('前の人'), false); assert.equal(cache.readStatus('other'), null);
});
test('送信中に作り直した画面へ復元を伝え、別人・離れた画面へは伝えない', () => {
  const { cache } = setup();
  const old: (string | null)[] = [], current: (string | null)[] = [], other: (string | null)[] = [];
  const leave = cache.subscribeTitles('owner', (_id, title) => old.push(title));
  cache.subscribeTitles('other', (_id, title) => other.push(title));
  const finish = cache.beginBookTitle('owner', 'one', '家族旅');
  assert.equal(cache.titlePending('owner', 'one'), true);
  leave(); cache.subscribeTitles('owner', (_id, title) => current.push(title)); finish(null);
  assert.equal(cache.titlePending('owner', 'one'), false);
  assert.deepEqual(old, ['家族旅']); assert.deepEqual(current, [null]); assert.deepEqual(other, []);
});
