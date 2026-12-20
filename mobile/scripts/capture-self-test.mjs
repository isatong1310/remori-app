// PR #69 の残りを、本番と同じ画面部品＋固定データで確認する。実機・実サービスの検証ではない。
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const base = 'http://localhost:8100';
const out = new URL(process.env.REVIEW_OUTPUT || '../review/1025_04/supplement/', import.meta.url);
await mkdir(out, { recursive: true });
const server = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/expo/bin/cli', import.meta.url)), 'start', '--web', '--port', '8100', '--max-workers', '2'], {
  env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' }, stdio: 'pipe',
});
server.stdout.on('data', () => {});
server.stderr.on('data', data => process.stderr.write(data));
const deadline = setTimeout(() => { server.kill(); process.exit(1); }, 300000);
let browser, page;
const errors = [], external = [], checks = [], screenshots = [], accessibility = {};
try {
  let ready = false;
  for (let i = 0; i < 180; i++) {
    try { if ((await fetch(base, { signal: AbortSignal.timeout(2000) })).ok) { ready = true; break; } } catch {}
    if (server.exitCode !== null) throw Error('Expoが終了しました');
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.ok(ready, 'Expoの起動');
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
  page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'ja-JP', reducedMotion: 'reduce' });
  page.setDefaultTimeout(20000);
  await page.clock.setFixedTime(new Date('2026-10-26T03:00:00Z'));
  page.on('pageerror', error => errors.push(error.message));
  const photo = await readFile(new URL('../assets/review/trip-1.jpeg', import.meta.url));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (/^https?:/.test(url) && !url.startsWith(`${base}/`)) { external.push(url); return route.abort(); }
    if (url.includes('/review/relink-photo-')) return route.fulfill({ contentType: 'image/jpeg', body: photo });
    return route.continue();
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const open = async screen => {
    await page.goto(`${base}/review?screen=${screen}`);
    await page.locator('[role="button"], [role="tab"], input').first().waitFor({ timeout: 60000 });
    await page.getByTestId('startup-screen').waitFor({ state: 'hidden', timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
  };
  const shot = async name => {
    await page.waitForFunction(() => [...document.images].every(image => image.complete));
    await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, out)) });
    screenshots.push(name);
    accessibility[name] = await page.locator('body').ariaSnapshot();
  };

  for (const count of [0, 1, 2, 3, 6]) {
    await open(`ux-runtime-count-${count}`);
    await page.getByTestId(count ? 'now-card' : 'now-empty').waitFor();
    if (count === 0) await page.getByText('旅を1つ結ぶと、ここに「いまのきみ」が出るよ。旅をまとめて見て、たとえ話で伝えるね。', { exact: true }).waitFor();
    assert.equal(await page.getByTestId('now-change').count(), count > 1 ? 1 : 0);
    await shot(`remori-${count}-trips`);
    if (count) {
      await button('合ってる').scrollIntoViewIfNeeded();
      assert.ok(await button('合ってる').isEnabled());
    }
    await page.getByRole('tab', { name: '本', exact: true }).click();
    await page.getByText(`結んだ旅 ${count}/6`, { exact: true }).waitFor();
    await shot(`book-${count}-trips`);
    assert.equal(await page.locator('video,a[href*="/p/"]').count(), 0);
    if (count === 6) {
      await page.getByText('この本は6つの旅でいっぱい。次は新しい本に', { exact: true }).waitFor();
      await page.evaluate(() => { globalThis.uxReview.target = { kind: 'page', id: 'review-new-page' }; });
      await page.getByRole('button', { name: /^旅の思い出を残す。/ }).click();
      await page.waitForURL(url => url.pathname === '/p/review-new-page');
      // 製品ルートには本物のログインがない。遷移先のPageFlowは別の固定見本で確認する。
      await open('ux-new-book');
      await button('この本を、自分のものに').waitFor();
      assert.equal(await page.evaluate(() => globalThis.uxReview.calls.filter(call => call.path === '/api/p/review-new-page/link').length), 0);
      await shot('new-book-confirm');
      await button('この本を、自分のものに').click();
      await button('この日で、次へ').waitFor();
      assert.equal(await page.evaluate(() => globalThis.uxReview.calls.filter(call => call.path === '/api/p/review-new-page/link').length), 1);
      await shot('new-book-first-trip');
    }
  }
  checks.push('0・1・2・3・6旅のREMORIと本を操作。比較は2旅以降、目次には動画への直リンクなし', '満杯の本→模擬スキャンで新ページURLへ。遷移先は別の固定見本で確認後だけ登録→旅の日付入力（実認証を跨ぐ通しではない）');

  for (const screen of ['account-delete', 'account-failed', 'account-cleanup']) {
    await open(screen);
    const remove = button('アカウントを消す');
    assert.ok(await remove.isDisabled());
    await page.getByRole('checkbox', { name: '消したら、もとに戻せないことを確かめた', exact: true }).check();
    await shot(`${screen}-confirmed`);
    await remove.click();
    if (screen === 'account-failed') {
      await page.getByRole('alert').waitFor();
      assert.equal(await page.getByRole('heading', { name: '消したよ。', exact: true }).count(), 0);
      await page.getByRole('alert').scrollIntoViewIfNeeded(); await shot('account-error');
      await remove.click();
    }
    if (screen === 'account-cleanup') {
      await button('この端末のログインを消す').waitFor(); await shot('account-cleanup-retry');
      assert.equal(await remove.count(), 0);
      await button('この端末のログインを消す').click();
    }
    await page.getByRole('heading', { name: '消したよ。', exact: true }).waitFor();
    await shot(`${screen}-done`);
  }
  checks.push('削除の未確認時は無効・失敗後の再試行・サーバー削除後は端末の片付けだけ再試行（APIはモック）');

  await open('relink-flow');
  await button('川井キャンプ場の旅').click(); await button('つなぎ直す').waitFor();
  const requests = async () => JSON.parse(await page.getByTestId('relink-review-requests').getAttribute('aria-label'));
  assert.equal((await requests()).length, 0);
  await shot('relink-confirm');
  await button('つなぎ直す').evaluate(element => { element.click(); element.click(); element.click(); });
  await page.getByRole('heading', { name: 'つなぎ直したよ。' }).waitFor();
  assert.equal((await requests()).length, 1); await shot('relink-done');
  await button('つぎの旅をつなぎ直す').click();
  assert.ok(await button('川井キャンプ場の旅、つなぎ直し済み').isDisabled());
  for (const code of ['PAGE_USED', 'OTHER_OWNER', 'NOT_OPENED', 'SIGNED_OUT']) {
    await open(`relink-error-${code}`); await button('つなぎ直す').click();
    await page.getByRole('alert').waitFor();
    assert.equal(await page.getByRole('heading', { name: 'つなぎ直したよ。' }).count(), 0);
    await page.getByRole('alert').scrollIntoViewIfNeeded(); await shot(`relink-${code}`);
  }
  checks.push('紛失後のつなぎ直し：確認前は送信0・三重押しでも1回・成功した旅だけ無効・使用済み/他人/期限切れ/未ログインのエラー');

  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  await writeFile(new URL('accessibility.json', out), JSON.stringify(accessibility, null, 2) + '\n');
  await writeFile(new URL('validation.json', out), JSON.stringify({ renderer: 'Expo Web / Chromium', nativeDevice: false, viewport: '390x844', screenshots, checks, errors, external }, null, 2) + '\n');
  console.log(`補足確認完了: ${screenshots.length}枚`);
} catch (error) {
  await page?.screenshot({ path: fileURLToPath(new URL('failure.png', out)) });
  throw error;
} finally {
  clearTimeout(deadline); await browser?.close(); server.kill();
}
