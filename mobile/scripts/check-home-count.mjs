import { chromium, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const port = process.env.REVIEW_PORT ?? '8108';
const out = fileURLToPath(new URL('../review/1030_03/', import.meta.url));
await mkdir(`${out}/after`, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const checks = [], errors = [];
try {
  for (const [device, width, height, top, bottom] of [['iphone', 390, 844, 44, 34], ['android', 412, 915, 24, 24]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    await page.clock.install({ time: new Date('2026-10-30T03:00:00Z') });
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://localhost:${port}/review?screen=home-remori-navigation&safeTop=${top}&safeBottom=${bottom}`, { waitUntil: 'networkidle', timeout: 120000 });
    await expect(page.getByTestId('startup-screen')).toBeHidden();
    await page.getByRole('button', { name: 'REMORIの底を読み取る', exact: true }).click();
    await page.getByRole('tab', { name: '振り返る', exact: true }).click();
    await page.getByRole('tab', { name: 'いまのきみ', exact: true }).click();
    // 結んだ2件＋準備中1件。履歴の読込完了を待ち、実際の同一画面で重複も検査する。
    const total = page.getByText('きみの旅は、3つになったよ。', { exact: true });
    await expect(page.getByTestId('milestone-first')).toHaveText('きみの旅は、3つになったよ。');
    await expect(total).toHaveCount(1);
    await expect(page.getByText('きみの旅は、2つになったよ。', { exact: true })).toHaveCount(0);
    await expect(page.getByTestId('home-greeting')).toHaveText('おかえり。あと4ページで、1冊になるよ。');
    await page.evaluate(() => document.fonts.ready);
    // Expo Webの開発用Fast Refresh表示が、撮影用の時計により残らないよう終了を待つ。
    await page.clock.runFor(1000);
    await expect(page.locator('.__expo_fast_refresh')).toHaveCount(0);
    await page.screenshot({ path: `${out}/after/${device}-now.png` });
    await page.getByRole('button', { name: 'REMORIにさわる', exact: true }).click();
    await expect(page.getByTestId('remori-touch-fact')).toHaveText('きみの旅を、3つ覚えてるよ');
    await page.getByRole('tab', { name: 'ホーム', exact: true }).click();
    await page.getByRole('tab', { name: '振り返る', exact: true }).click();
    await page.getByRole('tab', { name: 'いまのきみ', exact: true }).click();
    await expect(page.getByTestId('home-greeting')).not.toHaveText('おかえり。あと4ページで、1冊になるよ。');
    await expect(page.getByTestId('milestone-first')).toHaveCount(0);
    checks.push(`${device}: 登録済み3件を1回だけ表示、結んだ2件との矛盾なし、タッチ時も3件、再訪時は節目を繰り返さない`);
    checks.push(`${device}: Expo WebのFast Refresh表示が終了し、稲妻がない状態で撮影`);
    await page.close();
  }
  expect(errors).toEqual([]);
  await writeFile(`${out}/home-count-results.json`, JSON.stringify({ renderer: 'Expo Web / Chromium（実機撮影ではない）', checks, errors }, null, 2));
  console.log(checks.join('\n'));
} finally { await browser.close(); }
