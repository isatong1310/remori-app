import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const base = 'http://localhost:8092';
const out = new URL('../review/1017_08/', import.meta.url);
const server = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/expo/bin/cli', import.meta.url)), 'start', '--web', '--port', '8092', '--max-workers', '2'], {
  env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' }, stdio: 'pipe', windowsHide: true,
});
server.stderr.on('data', data => process.stderr.write(data));
let browser;
try {
  await mkdir(out, { recursive: true });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(base)).ok) break; } catch {}
    if (server.exitCode !== null) throw Error('Expo終了');
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  browser = await chromium.launch({ channel: process.platform === 'win32' && !process.env.CHROMIUM_PATH ? 'msedge' : undefined, executablePath: process.env.CHROMIUM_PATH });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ja-JP', reducedMotion: 'reduce' });
  const errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (/^https?:/.test(url) && !url.startsWith(`${base}/`)) { external.push(url); return route.abort(); }
    return route.continue();
  });
  for (const platform of ['ios', 'android']) {
    await page.goto(`${base}/review?screen=scan-${platform}`);
    const text = `${platform === 'android' ? 'Androidの背面のまんなか' : 'iPhoneの上のほう'}を、そっと近づけてね。`;
    const guidance = page.getByText(text, { exact: true });
    await guidance.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every(image => image.complete));
    assert.equal(await page.getByText(platform === 'android' ? /iPhoneの上/ : /Androidの背面/).count(), 0);
    const box = await guidance.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844);
    assert.ok(await page.getByRole('button', { name: 'やめる', exact: true }).isEnabled());
    await page.screenshot({ path: fileURLToPath(new URL(`scan-${platform}.png`, out)) });
    await page.getByRole('button', { name: 'やめる', exact: true }).click();
    await page.getByRole('button', { name: 'REMORIにタッチする', exact: true }).waitFor();
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  await writeFile(new URL('scan-manifest.json', out), JSON.stringify({ renderer: 'Expo Web（ScanViewにios/androidを指定。実機画像ではない）', viewport: '390x844', checks: ['OSごとの案内', '反対のOSの文言なし', '案内が画面内に収まる', 'やめる操作'], errors, external }, null, 2) + '\n');
  console.log('初回スキャン：iPhone・Androidの案内と取消を確認');
} finally { await browser?.close(); server.kill(); }
