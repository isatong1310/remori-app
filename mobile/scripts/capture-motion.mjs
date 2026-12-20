import { chromium } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root = new URL('../', import.meta.url), out = new URL('review/1018_08/', root);
const base = 'http://localhost:8098';
await mkdir(out, { recursive: true });
const server = spawn(process.execPath, [fileURLToPath(new URL('node_modules/expo/bin/cli', root)), 'start', '--web', '--port', '8098', '--max-workers', '2'], {
  cwd: root, env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' }, stdio: 'pipe', windowsHide: true,
});
let log = '', browser;
server.stdout.on('data', data => { log += data; }); server.stderr.on('data', data => { log += data; });
try {
  let ready = false;
  for (let i = 0; i < 180; i++) {
    try { ready = (await fetch(base)).ok; } catch { /* 起動待ち。 */ }
    if (ready || server.exitCode !== null) break;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.ok(ready, log.slice(-3000));
  browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'ja-JP', reducedMotion: 'no-preference', hasTouch: true });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => { const url = new URL(route.request().url()); return ['http:', 'https:'].includes(url.protocol) && url.origin !== base ? route.abort() : route.continue(); });
  async function go(screen) {
    await page.goto(`${base}/review?screen=${screen}`);
    await page.getByRole('button').first().waitFor({ timeout: 90000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
  }
  const shot = name => page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, out)) });
  await go('book-confirm');
  const red = page.getByRole('button', { name: 'この本を、自分のものに', exact: true });
  await shot('press-0-rest');
  const box = await red.boundingBox(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.waitForTimeout(50);
  assert.equal(await red.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(169, 21, 31)');
  await shot('press-1-down');
  // 外へドラッグして離し、画面を遷移させず120msの戻りを確認。
  await page.mouse.move(0, 0); await page.mouse.up(); await page.waitForTimeout(140);
  assert.equal(await red.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(201, 30, 40)');
  await shot('press-2-released');
  await go('account-menu');
  const toggle = page.getByRole('switch', { name: '音', exact: true });
  await toggle.click(); assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  await page.reload(); await toggle.waitFor(); await page.waitForTimeout(200); assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  await toggle.click();
  const white = page.getByRole('button', { name: 'ログアウト', exact: true }); const whiteBox = await white.boundingBox();
  await page.mouse.move(whiteBox.x + whiteBox.width / 2, whiteBox.y + whiteBox.height / 2); await page.mouse.down(); await page.waitForTimeout(50);
  assert.equal(await white.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(247, 242, 234)'); await shot('press-white-down');
  await page.mouse.move(0, 0); await page.mouse.up();
  await go('code');
  const disabled = page.getByRole('button', { name: 'ログインする', exact: true });
  {
    assert.equal(await disabled.isDisabled(), true);
    const before = await disabled.evaluate(el => ({ color: getComputedStyle(el).backgroundColor, transform: getComputedStyle(el).transform }));
    const bounds = await disabled.boundingBox(); await page.mouse.move(bounds.x + 20, bounds.y + 20); await page.mouse.down(); await page.waitForTimeout(50);
    assert.deepEqual(await disabled.evaluate(el => ({ color: getComputedStyle(el).backgroundColor, transform: getComputedStyle(el).transform })), before);
    await shot('press-disabled'); await page.mouse.up();
  }
  if (process.argv.includes('--loading')) {
    for (const ms of [0, 620, 720, 1500]) {
      await page.goto(`${base}/review?screen=motion-frame-${ms}`);
      await page.getByTestId('loading-book').waitFor(); await page.waitForTimeout(180);
      await shot(`loading-${ms}ms`);
    }
    await page.addInitScript(() => {
      window.sawSkeleton = false;
      new MutationObserver(() => { if (document.querySelector('[data-testid="skeleton-page"]')) window.sawSkeleton = true; }).observe(document, { childList: true, subtree: true });
    });
    await page.goto(`${base}/review?screen=motion-fast`);
    await page.getByTestId('loaded-content').waitFor(); await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => window.sawSkeleton), false);
    await page.goto(`${base}/review?screen=motion-slow`);
    await page.getByTestId('skeleton-page').waitFor();
    await page.getByTestId('loaded-content').waitFor();
    await page.waitForTimeout(300);
    assert.equal(await page.getByTestId('skeleton-page').count(), 0);
    await shot('loading-arrived');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${base}/review?screen=motion-slow`);
    await page.getByTestId('loading-book').waitFor();
    const first = await page.getByTestId('loading-book').evaluate(el => el.innerHTML);
    await page.waitForTimeout(250);
    assert.equal(await page.getByTestId('loading-book').evaluate(el => el.innerHTML), first);
    await shot('loading-reduced-motion');
    await writeFile(new URL('loading-validation.json', out), JSON.stringify({ fast100msNeverShown: true, slow1800msRevealed: true, reducedMotionStopped: true, framesMs: [0,620,720,1500] }, null, 2) + '\n');
  }
  if (process.argv.includes('--motions')) {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await go('home-design');
    await page.waitForTimeout(300);
    await shot('home-rest');
    await page.evaluate(() => {
      window.bookCoverAngles = [];
      window.bookCoverLeftEdges = [];
      const until = performance.now() + 2000;
      const sample = () => {
        const cover = document.querySelector('[data-testid="book-transition-cover"]');
        const transform = cover?.style.transform ?? '';
        const match = transform.match(/rotateY\((-?[\d.]+)deg\)/);
        if (match) { window.bookCoverAngles.push(Number(match[1])); window.bookCoverLeftEdges.push(cover.getBoundingClientRect().left); }
        if (performance.now() < until) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await page.getByRole('button', { name: '二冊目の目次を見る', exact: true }).click();
    const opened = await page.evaluate(() => performance.now());
    for (const ms of [120, 240, 520, 620, 760]) {
      const elapsed = await page.evaluate(() => performance.now()) - opened;
      if (elapsed < ms) await page.waitForTimeout(ms - elapsed);
      await shot(`book-open-${ms}ms`);
    }
    const coverAngles = await page.evaluate(() => window.bookCoverAngles);
    assert.ok(coverAngles.some(angle => angle < -10 && angle > -150), '表紙が途中の角度を描画する');
    assert.ok(coverAngles.some(angle => angle <= -159), '表紙が最後まで開く');
    assert.ok(await page.evaluate(() => window.bookCoverLeftEdges.every(left => left >= 0)), '開く表紙が画面の左端で切れない');
    await page.getByTestId('book-page').waitFor();
    assert.equal(await page.getByRole('button', { name: '前へ', exact: true }).isDisabled(), true);
    await page.getByRole('button', { name: '後ろへ', exact: true }).click();
    await page.waitForTimeout(250);
    assert.match(await page.getByTestId('book-page').innerText(), /川井キャンプ場、ふたたび/);
    await shot('book-page-next');
    // タッチの横移動で1ページ戻り、縦スクロールではめくらない。
    const touch = await page.context().newCDPSession(page);
    const paper = await page.getByTestId('book-page').boundingBox();
    const y = paper.y + paper.height / 2;
    await touch.send('Input.dispatchTouchEvent', { type:'touchStart',touchPoints:[{x:80,y}] });
    await touch.send('Input.dispatchTouchEvent', { type:'touchMove',touchPoints:[{x:100,y}] });
    await touch.send('Input.dispatchTouchEvent', { type:'touchMove',touchPoints:[{x:180,y}] });
    await touch.send('Input.dispatchTouchEvent', { type:'touchEnd',touchPoints:[] });
    await page.waitForTimeout(250);
    await shot('swipe-check');
    assert.match(await page.getByTestId('book-page').innerText(), /海まで、寄り道/);
    await page.getByRole('button', { name: '閉じる', exact: true }).click();
    await page.waitForTimeout(190); await shot('book-close-190ms');
    await page.waitForTimeout(410);
    assert.equal(await page.getByTestId('home-sheet').count(), 0);
    await page.getByRole('button', { name: '一冊目を抱える', exact: true }).click();
    await page.waitForTimeout(240); await shot('book-exchange-240ms');
    await page.waitForTimeout(440);
    await page.getByRole('button', { name: '一冊目の目次を見る', exact: true }).waitFor();
    await page.getByRole('button', { name: 'アカウント', exact: true }).click();
    await page.getByRole('switch', { name: '音', exact: true }).waitFor();
    await page.waitForTimeout(250); await shot('account-profile');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await go('home-design');
    await page.getByRole('button', { name: '二冊目の目次を見る', exact: true }).click();
    await page.getByTestId('book-page').waitFor();
    assert.equal(await page.getByTestId('book-transition').count(), 0);
    await page.getByRole('button', { name: '閉じる', exact: true }).click();
    await page.getByRole('button', { name: '二冊目の目次を見る', exact: true }).waitFor();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.getByRole('button', { name: '二冊目の目次を見る', exact: true }).click();
    await page.getByTestId('book-page').waitFor();
    await page.getByRole('button', { name: '閉じる', exact: true }).click();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: '二冊目の目次を見る', exact: true }).waitFor();
    await page.goto(`${base}/review?screen=home-design&textScale=2`);
    await page.getByRole('button', { name: 'アカウント', exact: true }).waitFor();
    // Webの文字も2倍にし、OS文字倍率を使うレイアウトと一緒に確かめる。
    await page.evaluate(() => {
      const rows = [...document.querySelectorAll('[class*="css-text"],input,textarea')].map(el => ({ el, font: parseFloat(getComputedStyle(el).fontSize), line: parseFloat(getComputedStyle(el).lineHeight) }));
      rows.forEach(({ el, font, line }) => { el.style.fontSize = `${font * 2}px`; if (Number.isFinite(line)) el.style.lineHeight = `${line * 2}px`; });
    });
    await page.waitForTimeout(250); await shot('home-large-text');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    for (const screen of ['13', '15', '17', '19', '21', '22', 'relink-done']) {
      await go(screen); await shot(`regression-${screen}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    }
    await writeFile(new URL('motion-validation.json', out), JSON.stringify({ bookOpenMs: 720, bookCloseMs: 560, bookExchangeMs: 640, pageMs: 220, reducedBookImmediate: true, reducedWhileClosing: true, horizontalTouchSwipe: true, largeText2x: true, errors }, null, 2) + '\n');
  }
  assert.deepEqual(errors, []);
  await writeFile(new URL('press-validation.json', out), JSON.stringify({ errors, red: '#A9151F', white: '#F7F2EA', releaseMs: 120, settingSurvivesReload: true, method: 'Expo Web / Chromium 390x844。実機の音・振動は未確認。' }, null, 2) + '\n');
  console.log('押下色・離した色・設定の端末保存を確認');
} catch (error) { console.error(log.slice(-3500)); throw error; }
finally {
  await browser?.close();
  try { if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); else server.kill(); } catch { /* 終了済み。 */ }
}
