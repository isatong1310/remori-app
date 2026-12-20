import { chromium, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const phase = process.argv[2] ?? 'after';
const port = process.env.REVIEW_PORT ?? (phase === 'before' ? 8109 : 8108);
if (!['before', 'after'].includes(phase)) throw new Error('before / after を指定してください');
const out = fileURLToPath(new URL(`../review/${process.env.REVIEW_REQUEST ?? '1030_03'}/${phase}/`, import.meta.url));
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const errors = [], captures = [];
try {
  for (const [device, width, height, top, bottom] of [['iphone', 390, 844, 44, 34], ['android', 412, 915, 24, 24]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.status() >= 400 && response.url().includes('.bundle?')) errors.push(`Bundle HTTP ${response.status()}`); });
    for (const mode of ['first', 'home', 'shelf', 'register', 'bind', 'bound', 'read', 'loading', 'photos']) {
      await page.goto(`http://localhost:${port}/review?screen=home-remori-${mode}&safeTop=${top}&safeBottom=${bottom}`, { waitUntil: 'networkidle', timeout: 120000 });
      await expect(page.getByText(mode === 'loading' ? 'ひらいているよ' : 'REMORI', { exact: true }).first().or(page.getByRole('button').first()).first()).toBeVisible({ timeout: 60000 });
      await expect(page.getByTestId('startup-screen')).toBeHidden();
      await page.evaluate(() => document.fonts.ready);
      if (mode === 'read') await page.getByRole('button', { name: /話したことを、読み返す/ }).scrollIntoViewIfNeeded();
      if (mode === 'bind') await page.getByRole('button', { name: 'REMORIに、結ぶ', exact: true }).click();
      if (mode === 'register') await page.getByRole('button', { name: 'この旅で、はじめる', exact: true }).click();
      const name = `${device}-${mode}.png`;
      await page.screenshot({ path: `${out}/${name}`, fullPage: true });
      captures.push({ name, mode, width, height, safeTop: top, safeBottom: bottom });
      if (mode === 'read') {
        await page.getByRole('button', { name: /話したことを、読み返す/ }).click();
        await expect(page.getByText('予定を決めずに、海まで歩いたよ。', { exact: true })).toBeVisible();
        await page.getByText('予定を決めずに、海まで歩いたよ。', { exact: true }).scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${out}/${device}-conversation.png`, fullPage: true });
      }
    }
    await page.close();
  }
  expect(errors).toEqual([]);
  await writeFile(`${out}/manifest.json`, JSON.stringify({ renderer: 'Expo Web / Chromium（実機撮影ではない）', captures, errors }, null, 2));
  console.log(`${phase}: ${captures.length + 2}画面を描画、実行エラーなし`);
} finally { await browser.close(); }
