import test from 'node:test';
import assert from 'node:assert/strict';
import { attachPage, changeStatus, destination, linkPage, nameError, nameRemori, readPage, type OwnerPage } from '../src/lib/page';
import type { CallApi } from '../src/lib/api';
const owner: OwnerPage = { state: 'owner', page: { id: 'p1', position: 1 }, remoriName: 'リモリ', memory: null, media: [], chat: [], video: null, quote: null };
test('本の状態・呼び名・旅の状態で順に振り分ける', () => {
  for (const state of ['unlinked', 'needsCode', 'otherOwner', 'loosePage'] as const) assert.equal(destination({ state }), state);
  assert.equal(destination({ ...owner, remoriName: null }), 'name');
  assert.equal(destination(owner), 'register');
  for (const [status, result] of [['registered', 'wait'], ['collecting', 'collect'], ['cooking', 'later'], ['simmering', 'later'], ['served', 'later']] as const) assert.equal(destination({ ...owner, memory: { status } as OwnerPage['memory'] }), result);
});
test('所有状態を読むだけではlinkしない・書き込みはウェブと同じ本文', async () => {
  const calls: unknown[] = [];
  const api = (async (path: string, options: unknown) => { calls.push([path, options]); return owner; }) as CallApi;
  await readPage(api, 'p1');
  assert.deepEqual(calls, [['/api/p/p1/view', { signal: undefined }]]);
  await linkPage(api, 'p1', ' ACDE-FHJK '); await attachPage(api, 'p1'); await nameRemori(api, ' リモリ '); await changeStatus(api, 'p1', 'collecting');
  assert.deepEqual(calls.slice(1), [['/api/p/p1/link', { method: 'POST', body: { code: 'ACDE-FHJK' } }], ['/api/p/p1/attach', { method: 'POST', body: {} }], ['/api/owner/name', { method: 'POST', body: { name: 'リモリ' } }], ['/api/p/p1/status', { method: 'POST', body: { to: 'collecting' } }]]);
});
test('呼び名は見た目12文字かつ内部40文字まで', () => {
  assert.equal(nameError('👨‍👩‍👧‍👦'.repeat(5) + 'あ'.repeat(5)), null);
  assert.ok(nameError('👨‍👩‍👧‍👦'.repeat(5) + 'あ'.repeat(6)));
  assert.equal(nameError('あ'.repeat(12)), null);
  assert.ok(nameError('あ'.repeat(13))); assert.ok(nameError('  '));
});

test('HermesでSegmenterがなくても結合文字と家族の絵文字を数えられる', () => {
  const descriptor = Object.getOwnPropertyDescriptor(Intl,'Segmenter')!;
  try {
    Object.defineProperty(Intl,'Segmenter',{...descriptor,value:undefined});
    assert.equal(nameError('👨‍👩‍👧‍👦'.repeat(5) + 'あ'.repeat(5)),null);
    assert.ok(nameError('👨‍👩‍👧‍👦'.repeat(5) + 'あ'.repeat(6)));
    assert.equal(nameError('か\u3099'.repeat(12)),null);
    assert.ok(nameError('👨‍👩‍👧‍👦'.repeat(13)));
  } finally { Object.defineProperty(Intl,'Segmenter',descriptor); }
});
