import test from 'node:test';
import assert from 'node:assert/strict';
import { androidNavigation } from '../src/lib/android-navigation';
import { redirectSystemPath } from '../src/app/+native-intent';
import { AUTH_REDIRECT } from '../src/lib/auth-redirect';

test('Androidで開いている同じ本の再タッチは遷移せず、閉じたあとなら再び開く', () => {
  const path = 'https://remori.jp/p/book-1';
  const release = androidNavigation.hold({ kind: 'page', id: 'book-1' });
  try {
    assert.equal(redirectSystemPath({ path, initial: false }), null);
    assert.ok(redirectSystemPath({ path, initial: true }), '起動時には古い画面のしるしを使わない');
    assert.ok(redirectSystemPath({ path: 'https://remori.jp/r/remori-1', initial: false }));
  } finally { release(); }
  assert.ok(redirectSystemPath({ path, initial: false }));
});

test('Androidの送信中は別の本/底への遷移も止め、送信後は底の再解錠を許す', () => {
  const release = androidNavigation.hold(undefined, true);
  try {
    for (const part of ['p', 'r']) assert.equal(redirectSystemPath({ path: `https://remori.jp/${part}/second`, initial: false }), null);
  } finally { release(); }
  const path = 'https://remori.jp/r/second';
  assert.notEqual(redirectSystemPath({ path, initial: false }), redirectSystemPath({ path, initial: false }));
});

test('重なった画面の片方の解除で、もう片方の保護を消さない', () => {
  const first = androidNavigation.hold(undefined, true), second = androidNavigation.hold(undefined, true);
  try {
    first(); first();
    assert.equal(androidNavigation.ignores({ kind: 'page', id: 'book' }), true);
  } finally { second(); }
  assert.equal(androidNavigation.ignores({ kind: 'page', id: 'book' }), false);
});

test('ブラウザ認証の復帰は画面を作り直さず、冷起動と不正な復帰URLを区別する', () => {
  const finish = androidNavigation.beginAuth();
  try {
    assert.equal(redirectSystemPath({ path: `${AUTH_REDIRECT}?code=example`, initial: false }), null);
    assert.equal(redirectSystemPath({ path: `${AUTH_REDIRECT}?code=example`, initial: true }), '/');
    assert.equal(redirectSystemPath({ path: `${AUTH_REDIRECT}-extra?code=example`, initial: false }), '/?invalid=1');
  } finally { finish(); }
  assert.equal(androidNavigation.authenticating, false);
});
