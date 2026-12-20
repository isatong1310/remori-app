import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

// beforeは製品の修正前、afterは修正後に実行。同じ見本・端末幅を使う。
const phase = process.argv[2] ?? 'after';
assert(['before', 'after'].includes(phase));
const base = 'http://localhost:8097';
const out = new URL(`../review/1026_01/${phase}/`, import.meta.url);
await mkdir(out, { recursive: true });
const server = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/expo/bin/cli', import.meta.url)), 'start', '--web', '--port', '8097', '--max-workers', '2'], {
  env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' }, stdio: 'pipe',
});
server.stdout.on('data', () => {}); server.stderr.on('data', d => process.stderr.write(d));
let browser;
const deadline = setTimeout(() => { server.kill(); process.exit(1); }, 240000);
const errors = [], external = [], shots = [], measurements = [], checks = [];
try {
  for (let i = 0; i < 180; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise(r => setTimeout(r, 500)); }
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
  const page = await browser.newPage({ locale: 'ja-JP', reducedMotion: 'reduce' });
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => { const url = route.request().url(); if (/^https?:/.test(url) && !url.startsWith(base)) { external.push(url); return route.abort(); } return route.continue(); });
  async function open(screen, width = 390, scale = 1) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 667 });
    await page.goto(`${base}/review?screen=${screen}&textScale=${scale}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.locator('[role=button], [role=tab]').first().waitFor({ timeout: 60000 });
    await page.getByTestId('startup-screen').waitFor({ state: 'hidden', timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    if (scale !== 1) await page.evaluate(scale => {
      const text = [...document.querySelectorAll('[class*="css-text"],input,textarea')].map(el => ({ el, font: parseFloat(getComputedStyle(el).fontSize), line: parseFloat(getComputedStyle(el).lineHeight) }));
      for (const { el, font, line } of text) { el.style.fontSize = `${font * scale}px`; if (Number.isFinite(line)) el.style.lineHeight = `${line * scale}px`; }
    }, scale);
    await page.waitForFunction(() => [...document.images].every(image => image.complete));
    await page.waitForTimeout(350);
  }
  async function shot(name) { await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, out)), fullPage: true }); shots.push(name); }
  for (const width of [390, 375]) {
    await open('ux-index-full', width);
    await page.getByTestId('books-current').scrollIntoViewIfNeeded(); await shot(`book-${width}`);
    await open('19-summary', width);
    measurements.push({ screen: 'waiting', width, summary: await page.getByTestId('trip-page').boundingBox() }); await shot(`waiting-${width}`);
    await page.getByTestId('trip-page').scrollIntoViewIfNeeded(); await shot(`summary-${width}`);
    await open('19-summary-failed', width); await shot(`failed-${width}`);
    await open('24', width); await shot(`complete-${width}`);
  }
  for (const scale of [2, 3.2]) {
    await open('ux-books', 320, scale); await shot(`tabs-${scale}x-320`);
    if (phase === 'after') {
      const label = page.getByRole('tab', { name: 'REMORI', exact: true }).getByText('REMORI', { exact: true });
      const size = await label.evaluate(el => ({ height: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight), font: parseFloat(getComputedStyle(el).fontSize) }));
      assert(size.font >= 12 * scale - .1, '文字を縮めない');
      assert(size.height <= size.line + 1, 'REMORIを途中で分断しない');
      await page.getByRole('tab', { name: 'マップ', exact: true }).click();
      assert.equal(await page.getByRole('tab', { name: 'マップ', exact: true }).getAttribute('aria-selected'), 'true');
      checks.push(`320px・文字${scale}倍：REMORIが1行、タブ切替可`);
    }
  }
  await open('progress-45');
  measurements.push({ screen: 'conversation', progressBars: await page.getByRole('progressbar').count() }); await shot('conversation-thread');
  if (phase === 'after') {
    assert.equal(await page.getByRole('progressbar').count(), 0); checks.push('会話に終わりの割合を読み上げない');
    await open('ux-index-mixed', 320);
    const windows = page.getByTestId('book-windows'), card = page.getByTestId('book-page');
    assert.equal(await windows.getByRole('button').count(), 3);
    assert.equal(await windows.getByRole('img', { name: /ページ：まだ結んでいない$/ }).count(), 3);
    const pending = windows.getByRole('button', { name: '3ページ：夕暮れの街歩き、準備中', exact: true });
    await pending.click();
    assert.match(await card.innerText(), /03ページ　準備中/);
    assert.equal(await pending.getAttribute('aria-selected'), 'true');
    await page.getByRole('button', { name: '後ろへ', exact: true }).click();
    assert.match(await card.innerText(), /04ページ　結んだ旅/);
    assert.equal(await page.getByRole('button', { name: '後ろへ', exact: true }).isDisabled(), true);
    const first = windows.getByRole('button', { name: '1ページ：海まで、寄り道、結んだ旅', exact: true });
    await first.focus(); await page.keyboard.press('Enter');
    assert.match(await card.innerText(), /01ページ　結んだ旅/);
    assert.equal(await page.getByRole('button', { name: '前へ', exact: true }).isDisabled(), true);
    for (const button of await windows.getByRole('button').all()) { const box = await button.boundingBox(); assert(box.width >= 44 && box.height >= 44); }
    assert.equal(await page.evaluate(() => globalThis.uxReview.calls.length), 0);
    assert.match(page.url(), /review\?screen=ux-index-mixed/);
    await windows.scrollIntoViewIfNeeded(); await shot('book-mixed-320');
    checks.push('空き・準備中・結んだ旅の混在：窓/矢印/Enterで物理ページと一致、44px以上、API通信・動画への移動なし');
    await open('ux-index-empty');
    assert.equal(await page.getByTestId('book-windows').getByRole('button').count(), 0);
    await page.getByText('最初の旅は、本のページから。', { exact: true }).scrollIntoViewIfNeeded(); await shot('book-empty');
    checks.push('空の本は6つの空き窓、目次選択ボタンなし');
    await open('ux-index-full');
    assert.equal(await page.getByTestId('book-windows').getByRole('button').count(), 6);
    assert.match(await page.getByRole('button', { name: /^旅の思い出を残す。/ }).getAttribute('aria-label'), /新しい本/);
    const sixth = page.getByTestId('book-windows').getByRole('button', { name: /^6ページ/ });
    await sixth.click(); assert.match(await page.getByTestId('book-page').innerText(), /06ページ/);
    await page.getByTestId('books-current').scrollIntoViewIfNeeded(); await shot('book-sixth');
    checks.push('満杯の本：6ページを直接選択、新しい本の案内を維持');
    await open('24');
    const cards = page.getByTestId('bound-trip-cards');
    const sizes = await cards.locator('img').evaluateAll(images => images.map(el => ({ width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height })));
    assert.equal(sizes.length, 6); assert(sizes.every(size => size.width > 70 && size.height > 90));
    await page.setViewportSize({ width: 320, height: 667 }); await page.waitForTimeout(300);
    const resized = await cards.locator('img').first().boundingBox(); assert(resized.width > 60 && resized.width < sizes[0].width);
    checks.push('完成時の6枚が描画され、幅変更後も写真寸法が更新される');
    await open('ux-now');
    assert.equal(await page.getByRole('tab').count(), 4);
    for (const name of ['本', 'マップ', 'REMORI', 'じぶん']) assert.equal(await page.getByRole('tab', { name, exact: true }).isVisible(), true);
    await shot('remori-tabs');
    checks.push('REMORI画面でも4タブを表示');
    // 動きを減らさない場合も、直接選択後にページ送りが再び使える。
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await open('ux-index-full');
    await page.getByTestId('book-windows').getByRole('button', { name: /^6ページ/ }).click();
    await page.waitForTimeout(350);
    await page.getByRole('button', { name: '前へ', exact: true }).click();
    await page.waitForTimeout(350);
    assert.match(await page.getByTestId('book-page').innerText(), /05ページ/);
    const opacity = await page.getByTestId('book-page').evaluate(el => Number(getComputedStyle(el).opacity)); assert.equal(opacity, 1);
    checks.push('通常の動きでも直接選択→前の旅へ進み、表示が戻る');
  }
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  await writeFile(new URL('checks.json', out), JSON.stringify({ phase, mock: true, shots, measurements, checks, errors, external }, null, 2) + '\n');
  console.log(`${phase}: ${shots.length}枚、画面エラー・外部通信なし`);
} finally { clearTimeout(deadline); await browser?.close(); server.kill(); }
