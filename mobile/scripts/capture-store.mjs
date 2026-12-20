// 依頼1018_09。既存の /review を操作して撮影し、画面・文言・素材は加工しない。
// 実行: cd mobile && node scripts/capture-store.mjs
import { chromium } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = new URL('../', import.meta.url);
const out = new URL('review/store/', root);
const port = 8099;
const base = `http://localhost:${port}`;
const viewport = { width: 440, height: 956 };
const deviceScaleFactor = 3;
const shots = [
  { file: '01_scan.png', screen: 'scan-ios', button: 'やめる' },
  { file: '02_choose.png', screen: '13', button: '選んだ 3 つで、REMORI と話す' },
  { file: '03_talk.png', screen: 'talk-live', button: '話す' },
  { file: '04_bind.png', screen: '21', button: '結んだ旅を見る' },
  { file: '05_home.png', screen: 'home-design', button: '二冊目の目次を見る' },
];
await mkdir(out, { recursive: true });
// 別の開発サーバーを誤って撮らないよう、使用中のポートは断る。
const { createServer } = await import('node:net');
const probe = createServer();
await new Promise((resolve, reject) => {
  probe.once('error', reject);
  probe.listen(port, () => probe.close(resolve));
});
const server = spawn(process.execPath, [fileURLToPath(new URL('node_modules/expo/bin/cli', root)), 'start', '--web', '--port', String(port), '--max-workers', '2'], {
  cwd: root,
  env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' },
  stdio: 'pipe', windowsHide: true, detached: process.platform !== 'win32',
});
let log = '', serverError, browser;
server.on('error', error => { serverError = error; });
const appendLog = data => { log = (log + data).slice(-6000); };
server.stdout.on('data', appendLog);
server.stderr.on('data', appendLog);

function dimensions(png) {
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG形式');
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

try {
  let ready = false;
  for (let i = 0; i < 180; i++) {
    if (serverError) throw serverError;
    if (server.exitCode !== null) break;
    try { ready = (await fetch(base, { signal: AbortSignal.timeout(1500) })).ok; } catch { /* 起動待ち。 */ }
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.ok(ready, `Expo Webが起動する\n${log}`);
  browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, args: ['--disable-gpu'] });
  const images = [];
  const errors = [], blockedRequests = [];

  async function capture(shot) {
    // 毎回まっさらな端末設定で撮る。動きを減らす設定はアプリ既存の対応を使う。
    const context = await browser.newContext({ viewport, deviceScaleFactor, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce', colorScheme: 'light', hasTouch: true, serviceWorkers: 'block' });
    try {
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (['http:', 'https:'].includes(url.protocol) && (url.origin !== base || url.pathname.startsWith('/api/'))) {
          blockedRequests.push(url.origin + url.pathname);
          return route.abort();
        }
        return route.continue();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(90000);
      page.on('pageerror', error => errors.push(error.message));
      await page.clock.setFixedTime(new Date('2026-10-18T00:41:00Z'));
      await page.goto(`${base}/review?screen=${shot.screen}`);
      await page.getByRole('button', { name: shot.button, exact: true }).waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() => [...document.images].every(img => img.complete && img.naturalWidth > 0));

      if (shot.screen === 'talk-live') {
        // 同じ架空の旅の既存の返答（17の見本）を、通常の入力操作で送る。
        await page.getByRole('textbox', { name: 'REMORIに話す' }).fill('急がなくていいのが、うれしかった。');
        await page.getByRole('button', { name: '話す', exact: true }).click();
        await page.getByText('ゆっくり、聞いているよ。', { exact: true }).waitFor();
        assert.equal(await page.getByText('あなた', { exact: true }).count(), 2, '本人の返答が2回ある');
        await page.getByRole('textbox', { name: 'REMORIに話す' }).blur();
      }
      // フォント・画像とレイアウトが落ち着いてから、通常のスクロール位置を使う。
      await page.waitForTimeout(500);
      if (shot.screen !== 'talk-live') {
        await page.evaluate(() => { for (const el of document.querySelectorAll('*')) if (el.scrollTop) el.scrollTop = 0; });
      }
      await page.mouse.move(0, 0);
      const text = await page.locator('body').innerText();
      assert.equal(await page.getByText('Uncaught Error', { exact: true }).count(), 0);
      assert.deepEqual(text.match(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g) ?? [], [], '個人のメールを表示しない');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width, '横にはみ出さない');
      const png = await page.screenshot({ animations: 'disabled', caret: 'hide', scale: 'device' });
      assert.deepEqual(dimensions(png), { width: 1320, height: 2868 }, shot.file);
      return png;
    } finally { await context.close(); }
  }

  for (const shot of shots) {
    const png = await capture(shot);
    // 別のブラウザーコンテキストでも、同じ画素になることを確認してから保存。
    const repeated = await capture(shot);
    if (!png.equals(repeated)) {
      const debug = new URL('.expo/store-debug/', root);
      await mkdir(debug, { recursive: true });
      await writeFile(new URL(shot.file, debug), png);
      await writeFile(new URL(`repeat-${shot.file}`, debug), repeated);
    }
    assert.ok(png.equals(repeated), `${shot.file}: 再撮影結果が一致する`);
    images.push(png);
    await writeFile(new URL(shot.file, out), png);
    console.log(`${shot.file}: 1320×2868、再撮影一致`);
  }
  assert.deepEqual(errors, [], '画面の実行エラーがない');
  assert.deepEqual(blockedRequests, [], '外部サービス・APIへの要求がない');

  // 原寸PNGを同率で縮めて横に並べる。追加ライブラリも画像の描き直しも不要。
  const sheet = await browser.newPage();
  const dataUrl = await sheet.evaluate(async sources => {
    const canvas = document.createElement('canvas');
    canvas.width = 5 * 330; canvas.height = 717;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    for (const [i, src] of sources.entries()) {
      const img = new Image(); img.src = src; await img.decode();
      ctx.drawImage(img, i * 330, 0, 330, 717);
    }
    return canvas.toDataURL('image/png');
  }, images.map(png => `data:image/png;base64,${png.toString('base64')}`));
  await writeFile(new URL('一覧.png', out), Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log('一覧.png: 1650×717。実行エラー・外部通信なし。');
} catch (error) { console.error(log); throw error; }
finally {
  await browser?.close();
  if (server.pid) {
    try {
      if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      else process.kill(-server.pid, 'SIGTERM');
    } catch { /* 終了済み。 */ }
  }
}
