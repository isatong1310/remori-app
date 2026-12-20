import { chromium } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { renderStartupSplash } from './startup-assets.mjs';

const root = new URL('../', import.meta.url), out = new URL('review/1018_10/', root);
const base = 'http://localhost:8100';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
let server, log = '';
try {
  const assetPage = await browser.newPage({ viewport: { width: 720, height: 720 }, deviceScaleFactor: 1 });
  const logo = await readFile(new URL('assets/remori/logo.webp', root));
  // 既存のロゴを描画した正方形を起動用PNGにする。AndroidとiOSで同じ180ptに収まる。
  if (process.argv.includes('--assets')) {
    await renderStartupSplash(browser);
    console.log('既存ロゴの起動用PNGを描画');
    if (process.argv.includes('--assets-only')) process.exitCode = 0;
  }
  if (!process.argv.includes('--assets-only')) {
    server = spawn(process.execPath, [fileURLToPath(new URL('node_modules/expo/bin/cli', root)), 'start', '--web', '--port', '8100', '--max-workers', '2'], {
      cwd: root, env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' }, stdio: 'pipe', windowsHide: true,
    });
    server.stdout.on('data', data => { log += data; }); server.stderr.on('data', data => { log += data; });
    let ready = false;
    for (let i = 0; i < 180; i++) {
      try { ready = (await fetch(base)).ok; } catch { /* 起動待ち。 */ }
      if (ready || server.exitCode !== null) break;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    assert.ok(ready, log.slice(-3000));
    const errors = [], manifest = [];
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'ja-JP', reducedMotion: 'no-preference', hasTouch: true });
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      return ['http:', 'https:'].includes(url.protocol) && url.origin !== base ? route.abort() : route.continue();
    });
    const shot = async name => {
      await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, out)) });
      manifest.push({ name, viewport: page.viewportSize() });
    };
    const go = async screen => {
      await page.goto(`${base}/review?screen=${screen}`);
      await page.waitForFunction(() => {
        const review = document.querySelector('[data-testid="startup-review"]');
        return review && !review.closest('[aria-hidden="true"]');
      }, undefined, { timeout: 90000 });
    };
    await page.goto(base);
    await page.getByRole('button', { name: 'ぼくと、はじめよう' }).waitFor({ timeout: 90000 });
    await page.getByTestId('startup-screen').waitFor({ state: 'detached', timeout: 90000 });
    assert.equal(await page.getByTestId('startup-screen').count(), 0, '通常起動が最初の画面へ到達する');
    await shot('destination');
    console.log('通常起動を確認。コマ送りを描画');

    for (const size of [{ width: 390, height: 844 }, { width: 375, height: 667 }]) {
      await page.setViewportSize(size);
      for (const frame of [-1, 0, 240, 520, 620, 720, 1500]) {
        await go(`startup-frame-${frame}`);
        await page.getByTestId('startup-logo').waitFor();
        await page.waitForTimeout(250);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), size.width);
        await shot(`${size.width}-frame-${frame}`);
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await go('startup-reveal'); await page.waitForTimeout(300); await shot('page-to-destination');

    // 同じ設定でOSの静止画を描画し、JSの最初の一枚と画素ごとに比較する。
    const config = JSON.parse(await readFile(new URL('app.json', root), 'utf8')).expo.plugins.find(item => Array.isArray(item) && item[0] === 'expo-splash-screen')[1];
    const splash = await readFile(new URL(config.image, root));
    await assetPage.setViewportSize({ width: 390, height: 844 });
    await assetPage.setContent(`<style>html,body{margin:0;width:100%;height:100%;background:${config.backgroundColor}}body{display:flex;align-items:center;justify-content:center}img{width:${config.imageWidth}px;height:${config.imageWidth}px;object-fit:contain}</style><img src="data:image/png;base64,${splash.toString('base64')}">`);
    await assetPage.locator('img').evaluate(image => image.decode());
    const native = await assetPage.screenshot({ path: fileURLToPath(new URL('native-config-preview.png', out)) });
    const initial = await readFile(new URL('390-frame--1.png', out));
    const difference = await assetPage.evaluate(async ({ native, initial }) => {
      const pixels = async data => {
        const img = new Image(); img.src = `data:image/png;base64,${data}`; await img.decode();
        const c = document.createElement('canvas'); c.width = 390; c.height = 844;
        const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0); return ctx.getImageData(0, 0, 390, 844).data;
      };
      const a = await pixels(native), b = await pixels(initial);
      let changed = 0, maximum = 0;
      for (let i = 0; i < a.length; i += 4) {
        const diff = Math.max(...[0, 1, 2, 3].map(c => Math.abs(a[i+c]-b[i+c])));
        if (diff) changed++; maximum = Math.max(maximum, diff);
      }
      return { changedPixels: changed, maxChannelDifference: maximum };
    }, { native: native.toString('base64'), initial: initial.toString('base64') });
    assert.equal(difference.changedPixels, 0, '起動設定とJSの最初の絵が一致する');
    console.log('起動設定と最初の絵の画素差: 0');
    await assetPage.setViewportSize({ width: 820, height: 905 });
    await assetPage.setContent(`<style>body{margin:0;background:#f7f2ea;color:#332d2b;font:14px sans-serif}main{display:flex;gap:20px;padding:20px}figure{margin:0}figcaption{height:28px}img{width:390px;height:844px}</style><main><figure><figcaption>起動設定の描画見本（実機ではありません）</figcaption><img src="data:image/png;base64,${native.toString('base64')}"></figure><figure><figcaption>JSの最初の一枚・画素差 ${difference.changedPixels}</figcaption><img src="data:image/png;base64,${initial.toString('base64')}"></figure></main>`);
    await assetPage.screenshot({ path: fileURLToPath(new URL('splash-comparison.png', out)) });

    await page.addInitScript(() => {
      window.startupSamples = [];
      const sample = () => {
        const character = document.querySelector('[data-testid="startup-character"]');
        const screen = character?.closest('[data-testid="startup-screen"]');
        if (character && !screen.closest('[aria-hidden="true"]')) window.startupSamples.push({ opacity: Number(getComputedStyle(character).opacity), time: performance.now() });
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    for (const screen of ['startup-fast', 'startup-boundary']) {
      await go(screen);
      await page.getByTestId('startup-destination').waitFor();
      await page.getByTestId('startup-screen').waitFor({ state: 'detached' });
      const samples = await page.evaluate(() => window.startupSamples);
      assert.ok(samples.length > 0);
      assert.ok(samples.every(sample => sample.opacity === 0), `${screen}: キャラクターをちらつかせない`);
    }
    await go('startup-slow');
    await page.waitForFunction(() => window.startupSamples.some(sample => sample.opacity > .5));
    await shot('live-waiting');
    assert.equal(await page.locator('[data-testid^="skeleton-"]').count(), 0, '起動中に通常の骨組みを重ねない');
    await page.getByTestId('startup-screen').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: '読み込みを再確認' }).click();
    await page.getByTestId('skeleton-page').waitFor();
    assert.equal(await page.getByTestId('startup-screen').count(), 0, '2回目の読み込みは通常の表示');
    await shot('later-loading-unchanged');

    await go('startup-nested');
    await page.waitForFunction(() => window.startupSamples.some(sample => sample.opacity > .5));
    await page.waitForTimeout(2100);
    assert.ok(await page.getByTestId('startup-screen').count(), '入れ子の読み込みも起動画面で待つ');
    await page.getByTestId('startup-screen').waitFor({ state: 'detached' });
    await page.getByTestId('startup-destination').waitFor();

    // フォントを待つ段階から表示し、失敗しても従来の代替フォントで画面へ進める。
    await page.route('**/*.ttf*', async route => {
      await new Promise(resolve => setTimeout(resolve, 1200));
      await route.continue();
    });
    await page.goto(base);
    await page.waitForFunction(() => window.startupSamples.some(sample => sample.opacity > .5));
    await shot('font-wait');
    await page.getByTestId('startup-screen').waitFor({ state: 'detached' });
    await page.unroute('**/*.ttf*');
    await page.route('**/*.ttf*', route => route.abort());
    await page.goto(base);
    await page.getByRole('button', { name: 'ぼくと、はじめよう' }).waitFor();
    await page.getByTestId('startup-screen').waitFor({ state: 'detached' });
    await page.unroute('**/*.ttf*');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await go('startup-reduced'); await page.waitForTimeout(250);
    const state = await page.getByTestId('startup-screen').evaluate(el => el.innerHTML);
    await page.waitForTimeout(400);
    assert.equal(await page.getByTestId('startup-screen').evaluate(el => el.innerHTML), state, '動きを減らす設定では静止');
    await shot('reduced-motion');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForTimeout(800);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(100);
    const stopped = await page.getByTestId('startup-screen').evaluate(el => el.innerHTML);
    await page.waitForTimeout(400);
    assert.equal(await page.getByTestId('startup-screen').evaluate(el => el.innerHTML), stopped, '途中で設定を変えても静止');
    assert.deepEqual(errors, []);
    await writeFile(new URL('validation.json', out), JSON.stringify({
      method: 'Expo Web / Edge。OSの起動画面は設定から描画した見本。iPhone/Androidの実機起動は未確認。',
      source: 'assets/remori/logo.webp', sourceSha256: createHash('sha256').update(logo).digest('hex'),
      splashWidth: config.imageWidth, splashBackground: config.backgroundColor, difference,
      normalLaunch: true, fast100msLogoOnly: true, boundary300msLogoOnly: true, slowWait: true, nestedWait: true,
      fontLoadingVisible: true, fontFailureReachesDestination: true,
      laterLoadingUnchanged: true, reducedMotionStatic: true, reducedMotionChangedWhileWaiting: true, errors, manifest,
    }, null, 2) + '\n');
    console.log('起動・高速読み込み・入れ子の待機・通常読み込み・減らす設定・つなぎ目の一致を確認');
  }
} catch (error) { console.error(log.slice(-3500)); throw error; }
finally {
  await browser.close();
  if (server) try { if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); else server.kill(); } catch { /* 終了済み。 */ }
}
