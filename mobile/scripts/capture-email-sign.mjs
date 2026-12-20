// 実際の画面を描画し、メール送信だけをローカルの返事に置き換える。
import { chromium } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = new URL('../', import.meta.url), out = new URL('review/1018_11/', root);
const base = 'http://localhost:8101';
await mkdir(out, { recursive: true });
const server = spawn(process.execPath, [fileURLToPath(new URL('node_modules/expo/bin/cli', root)), 'start', '--web', '--port', '8101', '--max-workers', '2'], {
  cwd: root, env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: base, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'local-review-only', CI: '1' }, stdio: 'pipe', windowsHide: true,
});
let log = '', browser;
server.stdout.on('data', data => { log += data; }); server.stderr.on('data', data => { log += data; });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
  let ready = false;
  for (let i = 0; i < 180; i++) {
    try { ready = (await fetch(base)).ok; } catch { /* 起動待ち。 */ }
    if (ready || server.exitCode !== null) break;
    await pause(500);
  }
  assert.ok(ready, log.slice(-3000));
  browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP', reducedMotion: 'no-preference', hasTouch: true });
  const page = await context.newPage();
  const errors = [], requests = [], frames = [];
  let otpFails = false, releaseOtp = null, holdOtp = false;
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/auth/v1/')) {
      requests.push({ path: url.pathname, body: route.request().postDataJSON() });
      if (holdOtp && url.pathname === '/auth/v1/otp') await new Promise(resolve => { releaseOtp = resolve; });
      const fail = otpFails || url.pathname === '/auth/v1/verify';
      return route.fulfill({ status: fail ? 400 : 200, contentType: 'application/json', body: JSON.stringify(fail ? { msg: 'local review failure' } : {}) });
    }
    return ['http:', 'https:'].includes(url.protocol) && url.origin !== base ? route.abort() : route.continue();
  });
  const email = page.getByRole('textbox', { name: 'メールアドレス', exact: true });
  const code = page.getByRole('textbox', { name: '届いた6桁の数字', exact: true });
  const group = page.getByTestId('email-sign-group');
  const send = () => page.getByRole('button', { name: '6桁の数字を送る', exact: true });
  const shot = name => page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, out)) });
  const transform = locator => locator.evaluate(el => {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    return { x: matrix.m41, y: matrix.m42 };
  });
  async function go(path = '/review?screen=email') {
    await page.goto(base + path);
    if (path === '/') await page.getByRole('button', { name: 'ぼくと、はじめよう', exact: true }).click({ timeout: 90000 });
    await email.waitFor({ timeout: 90000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every(image => image.complete));
    await page.waitForTimeout(300);
  }
  await go();
  const inputHandle = await email.elementHandle();
  for (const length of [0, 9, 10, 19, 20, 30, 254]) {
    await email.fill('a'.repeat(length)); await page.waitForTimeout(200);
    const mood = length >= 20 ? 'heavy' : length >= 10 ? 'medium' : 'normal';
    assert.equal(await page.getByTestId(`email-sign-face-${mood}`).count(), 1);
    const movement = await transform(group);
    assert.ok(Math.abs(movement.y - Math.min(length * .8, 24)) < .1, JSON.stringify({ length, movement }));
    assert.ok(Math.abs(movement.x) <= .71);
    assert.equal(await page.getByTestId('email-sign-sweat').count(), length >= 20 ? 1 : 0);
    assert.ok(await inputHandle.evaluate(el => el === document.activeElement), '入力ノードとフォーカスを維持');
    if ([0, 10, 20, 30].includes(length)) { await shot(`email-${length}`); frames.push({ length, ...movement }); }
  }
  const drops = [];
  for (let i = 0; i < 5; i++) { drops.push(await transform(page.getByTestId('email-sign-drop-0'))); await page.waitForTimeout(80); }
  assert.ok(new Set(drops.map(value => value.y)).size > 1, '汗が落ちる');
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  await page.evaluate(() => navigator.clipboard.writeText('paste.check@example.com'));
  await email.focus(); await page.keyboard.press('ControlOrMeta+A'); await page.keyboard.press('ControlOrMeta+V');
  assert.equal(await email.inputValue(), 'paste.check@example.com');
  assert.equal(await email.getAttribute('maxlength'), '254');
  assert.equal(await email.getAttribute('autocomplete'), 'email');
  await email.fill(''); await page.waitForTimeout(200);
  assert.equal((await transform(group)).y, 0);
  assert.equal(await send().isDisabled(), true);

  // 設定を実行中に切り替えても移動・揺れ・汗を止める。
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const length of [0, 10, 20, 30]) {
    await email.fill('a'.repeat(length)); await page.waitForTimeout(180);
    assert.deepEqual(await transform(group), { x: 0, y: 0 });
    assert.equal(await page.getByTestId('email-sign-sweat').count(), 0);
  }
  await shot('email-reduced-motion');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // 小さな画面・大きい文字でも入力欄と送信に到達できる。
  await page.setViewportSize({ width: 320, height: 568 });
  await go('/review?screen=email&textScale=3.2');
  await email.fill('long.address.for.review@example.com');
  await email.evaluate(el => el.scrollIntoView({ block: 'center' }));
  const box = await email.boundingBox();
  assert.ok(box.width >= 250 && box.height >= 56);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await shot('email-small-large-text');
  await send().scrollIntoViewIfNeeded(); assert.ok(await send().isVisible());
  await page.setViewportSize({ width: 390, height: 844 });

  await go('/');
  await email.fill('invalid'); await send().click();
  await page.getByText('メールアドレスを、もう一度見てみてね。', { exact: true }).waitFor();
  assert.equal(requests.length, 0);
  otpFails = true;
  await email.fill('review@example.com'); await send().click();
  await page.getByText('メールを送れなかったよ。少ししてからもう一度ためしてね', { exact: true }).waitFor();
  assert.equal(await page.getByTestId('email-sign-face-relief').count(), 0);
  assert.equal(await code.count(), 0); assert.ok(await email.isEditable());
  await shot('email-send-error');
  otpFails = false; holdOtp = true;
  await email.fill('  review@example.com  '); await email.press('Enter');
  for (let i = 0; i < 50 && !releaseOtp; i++) await pause(20);
  assert.ok(releaseOtp);
  await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
  assert.equal(requests.length, 2, '送信中の連打ではリクエストを増やさない');
  assert.equal(requests[1].body.email, 'review@example.com');
  assert.equal(requests[1].body.create_user, true);
  assert.equal(await email.isEditable(), false);
  // 時計を制御して、成功後の0.6秒と再送の60秒を境界まで確認する。
  const frozenTime = new Date('2026-10-18T12:00:00Z');
  await page.clock.install({ time: frozenTime });
  await page.clock.pauseAt(frozenTime);
  releaseOtp(); holdOtp = false;
  await page.getByTestId('email-sign-face-relief').waitFor();
  await page.clock.runFor(300);
  await shot('email-sent-relief');
  assert.equal(await code.count(), 0); assert.equal(await email.isEditable(), false);
  await page.keyboard.press('Escape');
  assert.equal(await email.count(), 1);
  await page.clock.runFor(299);
  assert.equal(await code.count(), 0);
  await page.clock.runFor(1);
  await code.waitFor();
  await shot('email-sent-code');
  assert.equal(requests.length, 2);
  const resend = page.getByRole('button', { name: /あと\d+秒で、もう一度送れるよ/ });
  assert.equal(await resend.isDisabled(), true);
  await code.fill('123456');
  await page.getByRole('button', { name: 'ログインする', exact: true }).click();
  await page.getByText('数字が違うか、時間がたったみたい。', { exact: false }).waitFor();
  assert.equal(requests.at(-1).body.token, '123456');
  assert.equal(requests.at(-1).body.type, 'email');
  await page.clock.fastForward(61000);
  await page.getByRole('button', { name: '新しい数字を送る', exact: true }).click();
  await page.getByText('新しい数字を送ったよ。', { exact: true }).waitFor();
  assert.equal(await page.getByTestId('email-sign-face-relief').count(), 0);
  assert.equal(await code.inputValue(), '');
  await page.getByRole('button', { name: 'メールを変える', exact: true }).click();
  assert.equal((await email.inputValue()).trim(), 'review@example.com');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await send().click(); await page.getByTestId('email-sign-face-relief').waitFor();
  assert.deepEqual(await transform(group), { x: 0, y: 0 });
  assert.deepEqual(await transform(page.getByTestId('email-sign-board')), { x: 0, y: 0 });
  await page.clock.runFor(600); await code.waitFor();
  assert.deepEqual(errors, []);
  await writeFile(new URL('validation.json', out), JSON.stringify({ frames, boundaries: [0,9,10,19,20,30,254], dropsFall: true, focusPreserved: true, clipboardPaste: true, reducedMotion: true, smallViewport: '320x568, textScale=3.2', invalidEmail: true, failedSendStaysOnEmail: true, duplicateSendBlocked: true, reliefMs: 600, resendCooldownSeconds: 60, verifyError: true, externalNetwork: false, errors }, null, 2) + '\n');
  console.log('メール看板・ログインの確認に合格');
} finally {
  await browser?.close();
  if (process.platform === 'win32' && server.exitCode === null) {
    try { execFileSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { server.kill(); }
  } else server.kill();
}
