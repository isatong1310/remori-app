import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi, ApiError } from '../src/lib/api';
import { loadBookCount, registerTarget, registrationFailure } from '../src/lib/registration';
import { OpenGrantMemory } from '../src/lib/open-grant';

function apiWith(fetcher: typeof fetch) {
  return createApi({ auth: { getSession: async () => ({ access_token: 'test', expires_at: 9999999999, user: { id: 'a' } }), refreshSession: async () => null, unauthorized: async () => {} }, fetcher });
}
test('本はcode:nullで登録し、解錠のAPIを呼ばない', async () => {
  const requests: string[] = [];
  const api = apiWith(async (url, init) => { requests.push(String(url)); assert.equal(init?.body, '{"code":null}'); return Response.json({ ok: true }); });
  assert.equal(await registerTarget(api, { kind: 'page', id: 'abc' }), null);
  assert.deepEqual(requests, ['https://remori.jp/api/p/abc/link']);
});
test('REMORIは登録の成功を待ってから解錠し、失敗したら解錠しない', async () => {
  const requests: string[] = [];
  const grant = { token: 'proof', expiresAt: '2030-01-01T00:00:00Z' };
  const api = apiWith(async (url) => { requests.push(String(url)); return Response.json(String(url).endsWith('/link') ? { ok: true } : grant); });
  assert.deepEqual(await registerTarget(api, { kind: 'remori', id: 'abc' }), grant);
  assert.deepEqual(requests, ['https://remori.jp/api/r/abc/link', 'https://remori.jp/api/r/abc/open']);
  requests.length = 0;
  const denied = apiWith(async (url) => { requests.push(String(url)); return Response.json({ error: 'このREMORIは、別のアカウントにつながっているよ' }, { status: 409 }); });
  await assert.rejects(registerTarget(denied, { kind: 'remori', id: 'abc' }));
  assert.equal(requests.length, 1);
});
test('409の買い足しページと、ほかの持ち主を混同しない', () => {
  assert.equal(registrationFailure(new ApiError('このページは、まだ本に入っていないよ', 409)), 'error');
  assert.equal(registrationFailure(new ApiError('この本は、別のアカウントにつながっているよ', 409)), 'other-owner');
  assert.equal(registrationFailure(new ApiError('このREMORIは、別のアカウントにつながっているよ', 403)), 'other-owner');
  assert.equal(registrationFailure(new ApiError('コードが合わないみたい', 403)), 'error');
  assert.equal(registrationFailure(new ApiError('見つからない', 404)), 'missing');
});
test('サーバーの errorCode があれば、文言ではなく種類で見分ける', async () => {
  assert.equal(registrationFailure(new ApiError('この本は、だれかのものだよ', 409, 'OTHER_OWNER')), 'other-owner');
  assert.equal(registrationFailure(new ApiError('このページは、まだ本に入っていないよ', 409, 'LOOSE_PAGE')), 'error');
  assert.equal(registrationFailure(new ApiError('別のアカウントにつながっているよ', 403, 'WRONG_CODE')), 'error');
  assert.equal(registrationFailure(new ApiError('ない', 404, 'MISSING')), 'missing');
  const api = apiWith(async () => Response.json({ error: 'この本は、別のアカウントにつながっているよ', errorCode: 'OTHER_OWNER' }, { status: 409 }));
  await assert.rejects(registerTarget(api, { kind: 'page', id: 'abc' }), (error: unknown) => error instanceof ApiError && error.code === 'OTHER_OWNER' && error.status === 409);
});
test('本の数はしるし付きAPIからだけ。未提供を0冊と表示しない', async () => {
  const api = apiWith(async (_url, init) => { assert.equal(new Headers(init?.headers).get('x-remori-open'), 'proof'); return Response.json({ bookCount: 2 }); });
  assert.equal(await loadBookCount(api, 'proof'), 2);
  assert.equal(await loadBookCount(apiWith(async () => new Response('missing', { status: 404 })), 'proof'), null);
  await assert.rejects(loadBookCount(apiWith(async () => Response.json({ books: [] })), 'proof'));
  await assert.rejects(loadBookCount(apiWith(async () => Response.json({ bookCount: -1 })), 'proof'));
});
test('しるしは30分・アカウントに限定し、再起動・ログアウトで失う', () => {
  let time = 1_800_000_000_000;
  const memory = new OpenGrantMemory(() => time);
  const grant = { token: 'proof', expiresAt: new Date(time + 30 * 60_000).toISOString() };
  memory.accept(grant, 'a');
  assert.equal(memory.read('a')?.token, 'proof');
  time += 30 * 60_000;
  assert.equal(memory.read('a'), null);
  assert.throws(() => memory.accept(grant, 'a'));
  const longGrant = { token: 'proof', expiresAt: new Date(time + 3600_000).toISOString() };
  memory.accept(longGrant, 'a');
  assert.equal(memory.read('a')?.expires, time + 30 * 60_000);
  assert.equal(memory.read('b'), null);
  memory.accept(longGrant, 'a'); memory.clear(); assert.equal(memory.read('a'), null);
  assert.equal(new OpenGrantMemory(() => time).read('a'), null);
});
