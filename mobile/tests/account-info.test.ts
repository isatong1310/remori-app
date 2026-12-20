import { test } from 'node:test';
import assert from 'node:assert/strict';
import app from '../app.json';
import { accountLinks, accountVersionLabel, openAccountLink } from '../src/lib/account-info';

test('個人情報とお問い合わせを指定のURLで開く（利用規約は足さない）', async () => {
  assert.deepEqual(accountLinks.map(link => link.label), ['個人情報の扱い', 'お問い合わせ']);
  const opened: string[] = [];
  for (const link of accountLinks) await openAccountLink(link, async url => { opened.push(url); });
  assert.deepEqual(opened, ['https://remori.jp/privacy', 'mailto:remori.official@gmail.com']);
});

test('expoConfig.versionを表示し、次の版も固定値にせず反映する', () => {
  assert.equal(accountVersionLabel(app.expo), `アプリのバージョン ${app.expo.version}`);
  assert.equal(accountVersionLabel({ version: '2.3.4' }), 'アプリのバージョン 2.3.4');
});

test('expoConfigがないときも同梱設定の版を表示する', () => {
  for (const config of [null, undefined, {}, { version: '' }]) {
    assert.equal(accountVersionLabel(config), `アプリのバージョン ${app.expo.version}`);
  }
});

test('メールアプリ未設定などの失敗を画面用のエラーにして再試行できる', async () => {
  for (const link of accountLinks) {
    await assert.rejects(openAccountLink(link, async () => { throw new Error('OS error'); }), {
      message: 'うまくいかなかったみたい。もう一度、試してみよう。',
    });
    await assert.doesNotReject(openAccountLink(link, async () => {}));
  }
});
