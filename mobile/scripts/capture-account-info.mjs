import { chromium } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const base = 'http://localhost:8095';
const root = new URL('../', import.meta.url);
const out = new URL('review/1018_05/', root);
const config = JSON.parse(await readFile(new URL('app.json', root), 'utf8'));
const versionLabel = `アプリのバージョン ${config.expo.version}`;
const expectedLinks = ['https://remori.jp/privacy', 'mailto:remori.official@gmail.com'];
await mkdir(out, { recursive: true });
const server = spawn(process.execPath, [fileURLToPath(new URL('node_modules/expo/bin/cli', root)), 'start', '--web', '--port', '8095', '--max-workers', '2'], {
  cwd: root, env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' },
  stdio: 'pipe', windowsHide: true, detached: process.platform !== 'win32',
});
let log = '', browser;
server.stdout.on('data', data => { log += data; });
server.stderr.on('data', data => { log += data; });
function stopServer() {
  try {
    if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else process.kill(-server.pid, 'SIGTERM');
  } catch { /* 既に終了しているときは何もしない。 */ }
}
const deadline = setTimeout(() => { stopServer(); process.exit(1); }, 8 * 60_000);
try {
  let ready = false;
  for (let i = 0; i < 120; i++) {
    try { ready = (await fetch(base)).ok; } catch { /* 起動するまで待つ。 */ }
    if (ready || server.exitCode !== null) break;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.ok(ready, log.slice(-2000));
  browser = await chromium.launch({ channel: process.platform === 'win32' && !process.env.CHROMIUM_PATH ? 'msedge' : undefined, executablePath: process.env.CHROMIUM_PATH });
  const errors = [], external = [], results = [];
  for (const [name, viewport] of [['iphone', { width: 390, height: 844 }], ['android', { width: 412, height: 915 }]]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1, locale: 'ja-JP', reducedMotion: 'reduce' });
    page.setDefaultTimeout(30_000);
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (['http:', 'https:'].includes(url.protocol) && url.origin !== base) { external.push(url.origin); return route.abort(); }
      return route.continue();
    });
    // OSのブラウザ・メールアプリを起動せず、Linkingから渡された宛先を確認する。
    await page.addInitScript(() => {
      window.openedAccountLinks = [];
      window.failAccountLink = false;
      window.open = url => {
        if (window.failAccountLink) throw new Error('OS error');
        window.openedAccountLinks.push(url);
        return null;
      };
    });
    await page.goto(`${base}/review?screen=account-menu`);
    const privacy = page.getByRole('link', { name: '個人情報の扱い', exact: true });
    const contact = page.getByRole('link', { name: 'お問い合わせ', exact: true });
    await privacy.waitFor({ timeout: 90_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every(image => image.complete));
    const version = page.getByText(versionLabel, { exact: true });
    assert.equal(await version.count(), 1);
    assert.equal(await version.evaluate(el => !!el.closest('a,button,[role="button"],[role="link"],[tabindex="0"]')), false);
    assert.equal(await page.getByRole('link').count(), 2);
    assert.equal(await page.getByRole('button').count(), 3);
    assert.equal(await page.getByText('利用規約', { exact: true }).count(), 0);
    const logout = await page.getByRole('button', { name: 'ログアウト', exact: true }).boundingBox();
    const boxes = [];
    for (const link of [privacy, contact]) {
      const box = await link.boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44 && box.y >= logout.y + logout.height);
      boxes.push(box);
      await link.click();
    }
    assert.deepEqual(await page.evaluate(() => window.openedAccountLinks), expectedLinks);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
    await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, out)) });
    await writeFile(new URL(`${name}.aria.txt`, out), await page.locator('body').ariaSnapshot() + '\n');
    await page.evaluate(() => { window.failAccountLink = true; });
    await contact.click();
    await page.getByRole('alert').waitFor();
    assert.equal(await page.getByRole('alert').innerText(), 'うまくいかなかったみたい。もう一度、試してみよう。');
    await page.evaluate(() => { window.failAccountLink = false; });
    await contact.click();
    assert.equal(await page.getByRole('alert').count(), 0);
    assert.deepEqual(await page.evaluate(() => window.openedAccountLinks), [...expectedLinks, expectedLinks[1]]);
    await page.getByRole('button', { name: 'アカウントを消す', exact: true }).click();
    await page.getByRole('checkbox').waitFor();
    await page.goto(`${base}/review?screen=account-menu`);
    await page.getByRole('button', { name: 'ログアウト', exact: true }).click();
    await page.getByRole('button', { name: 'ぼくと、はじめよう', exact: true }).waitFor();
    results.push({ name, viewport, linkBounds: boxes, opened: expectedLinks, versionLabel, failedLinkRetry: true, accountActions: true });
    await page.close();
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  await writeFile(new URL('manifest.json', out), JSON.stringify({ method: 'Expo Web / Chromium、iPhone・Android相当の画面寸法。実機・OSの読み上げ・外部アプリ起動は未確認。', results, errors, externalRequests: external }, null, 2) + '\n');
  console.log('アカウント画面2寸法・44px操作領域・読み上げ名・宛先・版・失敗後の再試行・既存操作を確認');
} catch (error) {
  console.error(log.slice(-3000));
  throw error;
} finally {
  clearTimeout(deadline);
  await browser?.close();
  stopServer();
}
