import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyTagUrl, readNdefTarget } from '../src/lib/tag-url';
import { redirectSystemPath } from '../src/app/+native-intent';
const bytes = (s: string) => Array.from(Buffer.from(s));

for (const [part, kind] of [['p', 'page'], ['r', 'remori']]) {
  test(`${part}のURLと圧縮NDEF・非圧縮NDEF・絶対URIを同じ行き先にする`, () => {
    const url = `https://remori.jp/${part}/abcdefgh2345`;
    const expected = { kind, id: 'abcdefgh2345' };
    assert.deepEqual(classifyTagUrl(url), expected);
    assert.deepEqual(readNdefTarget([{ tnf: 1, type: [85], payload: [4, ...bytes(url.slice(8))] }]), expected);
    assert.deepEqual(readNdefTarget([{ tnf: 1, type: 'U', payload: [0, ...bytes(url)] }]), expected);
    assert.deepEqual(readNdefTarget([{ tnf: 3, type: bytes(url), payload: [] }]), expected);
    const route = redirectSystemPath({ path: url, initial: true });
    assert.ok(route);
    assert.equal(new URL(route, 'https://example.test').searchParams.get('tag'), url);
  });
}
test('同じ底の外部リンクへの2回目のタッチも画面を更新する', () => {
  const path = 'https://remori.jp/r/abcdefgh2345';
  assert.notEqual(redirectSystemPath({ path, initial: true }), redirectSystemPath({ path, initial: false }));
});
for (const url of [
  'http://remori.jp/p/abc', 'https://www.remori.jp/p/abc', 'https://remori.jp.evil.test/p/abc',
  'https://remori.jp@evil.test/p/abc', 'https://evil.test@remori.jp/p/abc', 'https://remori.jp:443/p/abc',
  'https://remori.jp/p/abc/', 'https://remori.jp/p/abc?q=1', 'https://remori.jp/p/abc#x',
  'https://remori.jp/p/', 'https://remori.jp/p/a%2Fb', 'https://remori.jp/p/../r/abc',
  'https://remori.jp/p/本', 'https://remori.jp/p/abc\n', ' https://remori.jp/r/abc',
  'remori://p/abc', 'javascript:alert(1)', 'https://remori.jp/r/a\\b',
]) test(`対象外URLを拒否: ${JSON.stringify(url)}`, () => {
  assert.equal(classifyTagUrl(url), null);
  assert.equal(redirectSystemPath({ path: url, initial: false }), '/?invalid=1');
});
test('空・Text・不正バイト・複数URLを登録に使わない', () => {
  const url = { tnf: 1, type: [85], payload: [4, ...bytes('remori.jp/p/abc')] };
  assert.equal(readNdefTarget([]), null);
  assert.equal(readNdefTarget([{ tnf: 1, type: [84], payload: url.payload }]), null);
  assert.equal(readNdefTarget([{ ...url, payload: [4, 256] }]), null);
  assert.equal(readNdefTarget([{ ...url, payload: [] }]), null);
  assert.equal(readNdefTarget([url, url]), null);
  // https://www.remori.jp/p/abc（頭の決まり2）は、アプリの中で読んだときだけ受け付ける（前のアドレスのシール・10/22）
  assert.deepEqual(readNdefTarget([{ ...url, payload: [2, ...bytes('remori.jp/p/abc')] }]), { kind: 'page', id: 'abc' });
  assert.equal(readNdefTarget([{ ...url, payload: [9, ...bytes('remori.jp/p/abc')] }]), null);
});

test('アプリの中で読むシールは、前のアドレス（memoreat.vercel.app・www・http）で書いたものも同じ本・REMORIとして読む（10/22 社長「スキャンしても何も進まない」）', () => {
  const rec = (prefix: number, rest: string) => ({ tnf: 1, type: [85], payload: [prefix, ...bytes(rest)] });
  assert.deepEqual(readNdefTarget([rec(4, 'memoreat.vercel.app/p/AbC-12_x')]), { kind: 'page', id: 'AbC-12_x' });
  assert.deepEqual(readNdefTarget([rec(4, 'memoreat.vercel.app/r/8csxkz94agw4')]), { kind: 'remori', id: '8csxkz94agw4' });
  assert.deepEqual(readNdefTarget([rec(3, 'remori.jp/r/8csxkz94agw4')]), { kind: 'remori', id: '8csxkz94agw4' });
  assert.deepEqual(readNdefTarget([rec(1, 'remori.jp/p/abc')]), { kind: 'page', id: 'abc' });
  assert.deepEqual(readNdefTarget([rec(0, 'https://memoreat.vercel.app/p/abc')]), { kind: 'page', id: 'abc' });
  // ほかのアドレス・変な形は、これまでどおり読まない
  for (const bad of ['memoreat.vercel.app.evil.test/p/abc', 'evil.test/p/abc', 'memoreat.vercel.app/p/abc?q=1', 'memoreat.vercel.app/x/abc', 'memoreat.vercel.app/p/a/b']) {
    assert.equal(readNdefTarget([rec(4, bad)]), null, bad);
  }
  // 外からアプリを開くリンクは、これまでどおり https://remori.jp だけ
  assert.equal(classifyTagUrl('https://memoreat.vercel.app/p/abc'), null);
});
