import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const base = 'http://localhost:8096';
const out = new URL('../review/1022_06/', import.meta.url);
// 本物のAPIへ接続せず、撮影完了・失敗時にExpoも終了する。
const server = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/expo/bin/cli', import.meta.url)), 'start', '--web', '--port', '8096'], {
  windowsHide: true, stdio: 'pipe', env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' },
});
server.stdout.on('data', () => {});
server.stderr.on('data', data => process.stderr.write(data));
let browser;
const errors = [], external = [], screenshots = [], checks = [];
try {
  await mkdir(out, { recursive: true });
  let ready = false;
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(base, { signal: AbortSignal.timeout(2000) })).ok) { ready = true; break; } } catch {}
    if (server.exitCode !== null) throw Error('Expoが終了しました');
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.ok(ready, 'Expoの起動');
  browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ja-JP', reducedMotion: 'reduce' });
  page.setDefaultTimeout(30000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (/^https?:/.test(request.url()) && !request.url().startsWith(base)) external.push(request.url()); });
  const open = async screen => {
    if (page.url().startsWith(base)) await page.evaluate(() => localStorage.clear());
    await page.goto(`${base}/review?screen=${screen}`);
  };
  const shot = async name => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every(image => image.complete));
    await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, out)) });
    screenshots.push(`${name}.png`);
  };
  const button = name => page.getByRole('button', { name, exact: true });
  for (const [width, height] of [[390, 844], [375, 667]]) {
    console.log(`確認: ${width}×${height}`);
    await page.setViewportSize({ width, height });
    await open('kizuki-duplicate');
    const talkInput = page.getByRole('textbox', { name: '話す', exact: true });
    await talkInput.fill('思い出を大事にする人だと思う'); await button('話す').click();
    await page.getByRole('alert').waitFor();
    await button('もう一度、確かめる').click();
    await page.waitForFunction(() => !document.querySelector('[role="alert"]'));
    assert.equal(await talkInput.inputValue(), '思い出を大事にする人だと思う');
    await button('話す').click();
    await page.getByText('大事にする人かあ。じゃあ、そのスニーカーで、足が痛くなるとしたら？', { exact: true }).waitFor();
    assert.equal(await talkInput.inputValue(), '');
    assert.equal(await page.getByRole('alert').count(), 0);
    assert.equal(await page.getByText('思い出を大事にする人だと思う', { exact: true }).count(), 1);
    assert.equal(await page.getByText('途中の返事', { exact: true }).count(), 0);
    const ids = await page.evaluate(() => globalThis.talkFixReview.messageIds);
    assert.equal(ids.length, 2); assert.equal(ids[0], ids[1]);
    assert.match(ids[0], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    await shot(`duplicate-restored-${width}`);

    await open('name-changes-name-error');
    const nameInput = page.getByRole('textbox', { name: 'きみの名前を教えて', exact: true });
    const save = button('これで呼んでね');
    const atLimit = '👨‍👩‍👧‍👦'.repeat(5) + 'あ'.repeat(5);
    await nameInput.fill(atLimit); assert.equal(await save.isEnabled(), true); await shot(`name-40-${width}`);
    await nameInput.fill(atLimit + 'あ'); assert.equal(await save.isDisabled(), true); await shot(`name-41-${width}`);
    await nameInput.fill('あおい'); await save.click();
    await page.getByRole('alert').waitFor();
    assert.equal(await page.getByRole('alert').innerText(), '12文字までの名前で、教えてね。');
    assert.equal(await nameInput.inputValue(), 'あおい');
    await shot(`name-server-400-${width}`);

    for (const mode of ['match', 'mismatch', 'unknown']) {
      await open(`alive-home-3-answer-${mode}`);
      await page.getByTestId('home-greeting').waitFor();
      const greeting = await page.getByTestId('home-greeting').innerText();
      assert.equal(greeting.includes('この前の旅で、持っていった問いに答えてくれたね。'), mode === 'match');
      await shot(`greeting-${mode}-${width}`);
    }
  }
  checks.push('実際の送信処理で切断→未保存GET→同一UUIDの再送→duplicateの会話に置換し入力を消す',
    '名前の内部40文字は送信可、41文字は送信不可', 'HTTP 400の言葉をそのまま表示し入力を残す',
    '照合する旅が一致する見本だけ回答のあいさつを表示、不一致・未配信の見本では非表示');
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  await writeFile(new URL('validation.json', out), JSON.stringify({ fixture: true, nativeDevice: false, screenshots, checks, errors, external }, null, 2) + '\n');
  console.log(`確認完了: ${screenshots.length}枚`);
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    if (process.platform === 'win32') {
      const killer = spawn('taskkill', ['/pid', String(server.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      await new Promise(resolve => killer.once('exit', resolve));
    } else server.kill('SIGTERM');
  }
}
