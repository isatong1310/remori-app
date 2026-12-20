import { chromium, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const out = fileURLToPath(new URL('../review/1029_04/', import.meta.url));
const base = process.env.SELF_TEST_BASE || 'http://localhost:8104';
const browser = await chromium.launch({ headless: true, channel: process.env.REVIEW_BROWSER || 'msedge' });
const checks = [], errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  page.on('pageerror', error => errors.push(error.message));
  const button = name => page.getByRole('button', { name, exact: true });
  const field = name => page.getByRole('textbox', { name, exact: true });
  const requests = async () => JSON.parse(await page.getByTestId('login-review-requests').getAttribute('aria-label'));
  const open = async mode => { await page.goto(`${base}/review?screen=login-${mode}`, { waitUntil: 'networkidle' }); await button('Googleで続ける').waitFor(); };
  const done = () => expect(page.getByRole('heading', { name: 'ログインできたよ。' })).toBeVisible();
  const back = () => page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })));

  await open('password-android');
  await field('メールアドレス').fill('review@example.test'); await page.getByLabel('パスワード', { exact: true }).fill('Review-Password-8');
  await button('6桁の数字を送る').click(); await field('届いた6桁の数字').fill('123'); await expect(button('数字を確かめる')).toBeDisabled();
  await back(); await expect(field('メールアドレス')).toBeVisible();
  await page.getByLabel('パスワード', { exact: true }).fill('Review-Password-8'); await button('6桁の数字を送る').click();
  await field('届いた6桁の数字').fill('123456'); await button('数字を確かめる').click(); await done();
  checks.push('メール＋パスワード→6桁。桁不足では送信しない。戻る→やり直し→完了');

  for (const provider of ['Google', 'Apple']) {
    await open(`existing-${provider === 'Apple' ? 'ios' : 'android'}`);
    await button(`${provider}で続ける`).click(); await page.getByLabel('パスワード', { exact: true }).fill('Review-Password-8');
    await button('ログインする').click(); await done();
    expect((await requests()).filter(x => x.path === 'password')).toHaveLength(1);
    checks.push(`${provider}→既存パスワード→完了（認証モジュール・APIを差し替え）`);
  }
  for (const provider of ['Google', 'Apple']) {
    await open(`setup-${provider === 'Apple' ? 'ios' : 'android'}`); await button(`${provider}で続ける`).click();
    await page.getByLabel('新しいパスワード', { exact: true }).fill('Review-Password-8'); await page.getByLabel('もう一度、同じパスワード', { exact: true }).fill('Review-Password-8');
    await button('次へ・REMORIにタッチ').click(); await expect(button('タッチして始める')).toBeVisible();
    await back(); await expect(page.getByLabel('新しいパスワード', { exact: true })).toHaveValue('Review-Password-8');
    await button('次へ・REMORIにタッチ').click(); await button('タッチして始める').click(); await button('読み取りをやめる').click();
    expect((await requests()).filter(x => x.path === 'password')).toHaveLength(0);
    await button('タッチして始める').click(); await button('読み取りをやめる').waitFor();
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('login-review', { detail: 'remori' }))); await done();
    checks.push(`${provider}→新パスワード→所有確認。戻るで書きかけ保持、読取取消では未送信、再タッチで完了`);
  }
  await page.screenshot({ path: `${out}/login-complete.png` });
  expect(errors).toEqual([]);
  await writeFile(`${out}/login-results.json`, JSON.stringify({ checks, errors, nativeDevice: false, realProviders: false }, null, 2) + '\n');
  console.log(`${checks.length}項目 合格（実Google・Apple・メール配送・NFCは未実施）`);
} finally { await browser.close(); }
