import { chromium, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const phase = process.argv[2] ?? 'after';
if (!['before', 'after'].includes(phase)) throw Error('before / after を指定してください');
const port = process.env.REVIEW_PORT ?? (phase === 'before' ? 8109 : 8108);
const out = fileURLToPath(new URL(`../review/${process.env.REVIEW_REQUEST ?? '1030_03'}/${phase}/`, import.meta.url));
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const captures = [], errors = [];
try {
  for (const [device, width, height, top, bottom] of [['iphone', 390, 844, 44, 34], ['android', 412, 915, 24, 24]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    page.on('pageerror', error => errors.push(error.message));
    for (const [name, screen] of [['intro', 'single-intro'], ['first-setup', 'single-first'], ['login', 'email'], ['talk', 'talk-live'], ['startup', 'single-startup'], ['two-books', 'expiry-count7']]) {
      await page.goto(`http://localhost:${port}/review?screen=${screen}&safeTop=${top}&safeBottom=${bottom}`, { waitUntil: 'networkidle' });
      if (name === 'startup') await expect(page.getByTestId('loading-book')).toBeVisible();
      else { await expect(page.getByTestId('startup-screen')).toBeHidden(); await expect(page.getByRole('button').first()).toBeVisible(); }
      if (name === 'talk') await page.getByRole('button', { name: 'REMORIにさわる', exact: true }).scrollIntoViewIfNeeded();
      if (name === 'two-books') await page.getByRole('tab', { name: '振り返る', exact: true }).click();
      await page.screenshot({ path: `${out}/${device}-${name}.png` });
      captures.push({ device, screen, width, height, top, bottom, name });
    }
    await page.close();
  }
  expect(errors).toEqual([]);
  await writeFile(`${out}/extra-manifest.json`, JSON.stringify({ renderer: 'Expo Web / Chromium。実機ではない。', captures, errors }, null, 2));
  console.log(`${phase}: 起動・初回説明・設定・ログイン・会話・2冊の本棚 計${captures.length}枚`);
} finally { await browser.close(); }
