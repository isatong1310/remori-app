import { chromium, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../review/1029_04/', import.meta.url));
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: process.env.REVIEW_BROWSER || 'msedge' });
const before = process.argv.includes('--before');
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.clock.install({ time: new Date('2026-10-29T03:00:00Z') });
  await page.goto('http://localhost:8104/review?screen=single-runtime', { waitUntil: 'networkidle', timeout: 120000 });
  await page.getByRole('button', { name: '旅の準備をつづける' }).click();
  await page.getByRole('button', { name: '選んだ 2 つで、REMORI と話す' }).click();
  await page.getByRole('button', { name: 'REMORIの底を読み取る' }).click();
  await expect(page.getByText('あの日、いちばん心に残った景色は？')).toBeVisible();
  if (await page.getByRole('button', { name: '文字で書く', exact: true }).count()) await page.getByRole('button', { name: '文字で書く', exact: true }).click();
  const input = page.getByRole('textbox', { name: 'REMORIに話す' });
  await input.fill('夕方の海を見ながら、友だちと話したことを残したい。');
  await page.clock.fastForward(1801000);
  await expect(input).toHaveCount(0);
  await page.screenshot({ path: `${out}/${before ? 'before' : 'after'}-expired.png` });
  await page.getByRole('button', { name: 'REMORIの底を読み取る' }).click();
  await expect(page.getByText('あの日、いちばん心に残った景色は？')).toBeVisible();
  if (before && await page.getByRole('button', { name: '文字で書く', exact: true }).count()) await page.getByRole('button', { name: '文字で書く', exact: true }).click();
  await expect(input).toHaveValue(before ? '' : '夕方の海を見ながら、友だちと話したことを残したい。');
  await page.screenshot({ path: `${out}/${before ? 'before' : 'after'}-resumed.png` });
  if (!before) {
    await page.goto('http://localhost:8104/review?screen=single-new', { waitUntil: 'networkidle' });
    const button = name => page.getByRole('button', { name, exact: true });
    await button('旅を登録する ＋').click(); await button('2026年10月12日').click();
    await button('この日で、次へ').click(); await button('友だち').click(); await button('次へ').click();
    await page.getByLabel('地名で探す').fill('鎌倉'); await button('この場所で、次へ').click();
    await page.getByLabel('旅の名前', { exact: true }).fill('小さな秋の旅'); await button('この旅で、はじめる').click();
    await expect(button('写真・動画をひらく ＋')).toBeVisible(); await expect(page.getByText('小さな秋の旅', { exact: true })).toBeVisible();
    await page.screenshot({ path: `${out}/registered-without-touch.png` });
  }
  expect(errors).toEqual([]);
  await writeFile(`${out}/${before ? 'before' : 'after'}-expiry.json`, JSON.stringify({ draftLost: before, registrationWithoutTouch: !before, errors, renderer: 'Expo Web / Edge', nativeDevice: false }, null, 2) + '\n');
  console.log(before ? '再現: 再タッチ後に入力途中の文章が消えた' : '合格: 期限中は非表示、再タッチ後に入力途中の文章が戻った');
} finally { await browser.close(); }
