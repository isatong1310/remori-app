import { chromium, expect } from '@playwright/test';
import { mkdir, writeFile, copyFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const version = process.argv[2] ?? 'after';
if (!['tf15', 'after'].includes(version)) throw Error('tf15 / after を指定してください');
const port = process.env.REVIEW_PORT ?? (version === 'tf15' ? 8127 : 8126);
const root = fileURLToPath(new URL('../review/1030_06/', import.meta.url));
const scenes = [['first', '最初の画面'], ['home', 'ホーム'], ['shelf', '振り返る'], ['bound', '本にしまう'], ['read', '読み返す'], ['loading', '読み込み中']];
await mkdir(`${root}/${version}`, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const errors = [], captures = [];
try {
  for (const [device, width, height, top, bottom] of [['iphone', 390, 844, 44, 34], ['android', 412, 915, 24, 24]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.install();
    for (const [mode] of scenes) {
      await page.goto(`http://localhost:${port}/review?screen=home-remori-${mode}&safeTop=${top}&safeBottom=${bottom}`, { waitUntil: 'networkidle', timeout: 120000 });
      await expect(page.getByTestId('startup-screen')).toBeHidden({ timeout: 60000 });
      await expect(mode === 'loading' ? page.getByTestId('loading-book') : page.getByRole('button').first()).toBeVisible();
      if (mode === 'loading') await expect(page.getByText('ひらいているよ', { exact: true })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      // Expoの開発用表示が自然に消えるまで進める。要素や画像を加工しない。
      await page.clock.runFor(1500);
      if (mode === 'read') await page.getByRole('button', { name: /話したこと/ }).scrollIntoViewIfNeeded();
      await expect(page.getByText('Bundling…', { exact: true })).toHaveCount(0);
      await page.screenshot({ path: `${root}/${version}/${device}-${mode}.png` });
      captures.push({ device, mode, width, height, safeTop: top, safeBottom: bottom });
    }
    await page.close();
  }
  expect(errors).toEqual([]);
  await writeFile(`${root}/${version}/manifest.json`, JSON.stringify({ version, renderer: 'Expo Web / Chromium。実機ではない。', captures, errors }, null, 2));
  if (version === 'after') {
    await mkdir(`${root}/1030_05`, { recursive: true });
    await mkdir(`${root}/comparison`, { recursive: true });
    for (const device of ['iphone', 'android']) for (const [mode, label] of scenes) {
      await copyFile(`${root}/../1030_05/after/${device}-${mode}.png`, `${root}/1030_05/${device}-${mode}.png`);
      const images = await Promise.all(['tf15', '1030_05', 'after'].map(async dir => `data:image/png;base64,${(await readFile(`${root}/${dir}/${device}-${mode}.png`)).toString('base64')}`));
      const width = device === 'iphone' ? 390 : 412, height = device === 'iphone' ? 844 : 915;
      const page = await browser.newPage({ viewport: { width: width * 3 + 64, height: height + 110 } });
      await page.setContent(`<html lang="ja"><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;padding:16px;background:#edf0f2;color:#222;font-family:Arial,'Yu Gothic',sans-serif}h1{font-size:18px;margin:0 0 8px}p{font-size:12px;margin:0 0 10px}.row{display:flex;gap:16px}.label{font-size:14px;height:28px}img{display:block;width:${width}px;height:${height}px;object-fit:contain;object-position:top;background:white}</style><h1>${device === 'iphone' ? 'iPhone' : 'Android'}相当 — ${label}</h1><p>実コンポーネントのExpo Web描画・架空データ（実機撮影ではありません）</p><div class="row">${images.map((src, i) => `<div><div class="label">${['TestFlight 15（62bcdfe）', '1030_05（599c917）', '今回 1030_06'][i]}</div><img src="${src}"></div>`).join('')}</div></html>`);
      await page.locator('img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
      await page.screenshot({ path: `${root}/comparison/${device}-${mode}.png` });
      await page.close();
    }
  }
  console.log(`${version}: 12画面、実行エラー0${version === 'after' ? '、3版の比較PNG12枚' : ''}`);
} finally { await browser.close(); }
