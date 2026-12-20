import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../review/1031_01/', import.meta.url));
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const results = [];
try {
  for (const [device, width, height, top, bottom] of [['iphone', 390, 844, 47, 34], ['android', 412, 915, 24, 24]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.route('**/*', route => { const url = new URL(route.request().url()); return ['localhost', '127.0.0.1'].includes(url.hostname) || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort(); });
    async function open(mode, scale = 1) {
      await page.goto(`http://localhost:8131/review?screen=reflect-main-${mode}&textScale=${scale}&safeTop=${top}&safeBottom=${bottom}`, { waitUntil: 'networkidle', timeout: 120000 });
      await page.evaluate(() => document.fonts.ready);
      await page.getByTestId(mode.endsWith('loading') ? 'loading-book' : 'reflection-talk-entry').waitFor({ timeout: 120000 });
    }
    async function shot(name) {
      // PNGの生成でも動くExpo開発用の更新表示が消えてから撮る。
      await page.waitForTimeout(650);
      await page.locator('.__expo_fast_refresh').waitFor({ state: 'hidden', timeout: 15000 });
      await page.screenshot({ path: `${out}/${device}-${name}.png` });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      results.push({ device, screen: name, overflow, errors: [...errors] });
      assert.equal(overflow, false); assert.deepEqual(errors, []);
    }
    async function align(id) {
      await page.getByTestId(id).evaluate(element => element.scrollIntoView({ block: 'start' }));
      await page.waitForTimeout(180);
    }
    for (const count of [0, 1, 2, 6]) {
      await open(String(count));
      assert.equal(await page.getByRole('tab', { name: 'いまのきみ', exact: true }).getAttribute('aria-selected'), 'true');
      assert.deepEqual(await page.getByTestId('reflection-sections').getByRole('tab').allTextContents(), ['いまのきみ', '本棚', '地図']);
      await shot(`trips-${count}`);
      await align('thread'); await shot(`thread-${count}`);
      if (count) {
        await page.getByTestId('thread-photo-1').waitFor();
        assert.ok(await page.getByTestId('thread-photo-1').locator('img').evaluate(img => img.complete && img.naturalWidth > 0));
      }
      if (count > 1) {
        assert.ok(await page.getByTestId('thread-graph').locator('svg path').count());
        await page.getByTestId('thread-link-1').click();
        await page.getByTestId('thread-link-detail').waitFor();
        assert.match(await page.getByTestId('thread-link-detail').textContent(), /2026.05.12/);
        assert.match(await page.getByTestId('thread-link-detail').textContent(), /2026.06.12/);
        await page.getByTestId('thread-link-1').click();
      }
      else await page.getByTestId('thread-empty').waitFor();
      await page.getByRole('tab', { name: '本棚', exact: true }).click();
      await shot(`shelf-${count}`);
      if (count) { await page.getByTestId('shelf-book-1').click(); await align('books-current'); await shot(`contents-${count}`); }
    }
    await open('2-none'); await align('thread'); await shot('thread-no-findings');
    assert.equal(await page.getByTestId('thread-graph').locator('svg path').count(), 0);
    await open('2');
    await page.evaluate(() => { globalThis.reflectMainReview.delay(); globalThis.reflectMainReview.remount(); });
    await page.waitForTimeout(500);
    await page.getByTestId('reflection-talk-entry').waitFor();
    assert.equal(await page.getByTestId('loading-book').count(), 0);
    await shot('second-open');
    for (const section of ['地図', '本棚', 'ホーム', '振り返る']) {
      await page.getByRole('tab', { name: section, exact: true }).click();
      assert.equal(await page.getByTestId('loading-book').count(), 0);
      await shot(`second-${section}`);
    }
    await page.evaluate(() => globalThis.reflectMainReview.release());
    for (const count of [1, 2]) {
      await open(String(count));
      await page.getByRole('button', { name: 'ぼくと話す', exact: true }).click();
      await page.getByRole('button', { name: 'いいよ', exact: true }).waitFor();
      await page.waitForTimeout(350);
      await shot(`talk-intro-${count}`);
      await page.getByRole('button', { name: 'いいよ', exact: true }).click();
      await page.getByRole('textbox').fill('上手く馴染めていないんだと思う');
      await page.getByRole('button', { name: '話す', exact: true }).click();
      await page.waitForTimeout(400);
      assert.equal(await page.getByText('上手く馴染めていないんだと思う', { exact: true }).count(), 1);
      await shot(`talk-once-${count}`);
    }
    await open('2'); await page.evaluate(() => globalThis.reflectMainReview.expire());
    await page.getByRole('button', { name: 'REMORIの底を読み取る', exact: true }).waitFor();
    assert.equal(await page.getByTestId('reflection-talk-entry').count(), 0); await shot('expired');
    await open('0-loading'); await shot('first-loading');
    await open('6', 2); await align('thread'); await shot('large-thread');
    await page.getByRole('tab', { name: '本棚', exact: true }).click(); await shot('large-shelf');
    await page.close();
  }
} finally { await browser.close(); await writeFile(`${out}/capture-results.json`, JSON.stringify(results, null, 2)); }
console.log(`${results.length}画面の確認を完了`);
