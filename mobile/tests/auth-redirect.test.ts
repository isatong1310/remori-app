import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTH_REDIRECT, codeFromRedirect } from '../src/lib/auth-redirect';
import { redirectSystemPath } from '../src/app/+native-intent';

test('Googleのログインから戻ったアドレスから、ログインを終える番号を取り出す', () => {
  assert.equal(codeFromRedirect(`${AUTH_REDIRECT}?code=abc-123`), 'abc-123');
  assert.equal(codeFromRedirect(`${AUTH_REDIRECT}?state=x&code=a%2Fb`), 'a/b');
  assert.equal(codeFromRedirect(`${AUTH_REDIRECT}#code=zz`), 'zz');
  assert.equal(codeFromRedirect(`${AUTH_REDIRECT}?error=access_denied`), null, 'やめたとき・失敗したときは番号がない');
  assert.equal(codeFromRedirect('https://evil.test/?code=abc'), null, 'ちがうアドレスからは受け取らない');
  assert.equal(codeFromRedirect(`${AUTH_REDIRECT}/other?state=x&code=abc`), null, '同じ書き出しの別のパスからは受け取らない');
  assert.equal(codeFromRedirect(`${AUTH_REDIRECT}extra?state=x&code=abc`), null);
  assert.equal(codeFromRedirect(`${AUTH_REDIRECT}?code=%E0%A4%A`), null, '壊れたエンコードでも例外を投げない');
});

test('ログインから戻るアドレスでアプリが開いても、「おかしなリンク」の画面にしない', () => {
  assert.equal(redirectSystemPath({ path: `${AUTH_REDIRECT}?code=abc`, initial: false }), '/');
});
