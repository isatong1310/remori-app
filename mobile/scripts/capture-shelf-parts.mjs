import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../review/1031_02/', import.meta.url));
const origin = process.env.SHELF_REVIEW_URL || 'http://localhost:8132';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const results = [];
try {
  for (const [device, width, height, top, bottom] of [['iphone', 390, 844, 47, 34], ['android', 412, 915, 24, 24]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => { errors.push(String(error)); console.error(error); });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/shelf-review') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body,#root{height:100%;margin:0}#root{display:flex}*{box-sizing:border-box}</style></head><body><div id="root"></div><script src="${origin}/review/1031_02/index.bundle?platform=web&dev=true&hot=false"></script></body></html>` });
      return ['localhost', '127.0.0.1'].includes(url.hostname) || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort();
    });
    async function open(count, scale = 1, mode = '') {
      await page.goto(`${origin}/shelf-review?count=${count}&scale=${scale}&top=${top}&bottom=${bottom}&mode=${mode}`, { waitUntil: 'networkidle', timeout: 120000 });
      await page.getByTestId(mode === 'unavailable' ? 'in-book' : 'memory-bookshelf').waitFor({ timeout: 120000 });
      await page.evaluate(() => document.fonts.ready);
      if (scale > 1) {
        // OS拡大そのものではない。分岐だけでなく、実際の文字と行高も2倍にして折返しを負荷確認する。
        await page.evaluate(factor => {
          const texts = [...document.querySelectorAll('div,span,h1,h2,h3,p')].filter(el => [...el.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim()));
          const sizes = texts.map(el => [el, parseFloat(getComputedStyle(el).fontSize), parseFloat(getComputedStyle(el).lineHeight)]);
          for (const [el, size, line] of sizes) { el.style.fontSize = `${size * factor}px`; if (Number.isFinite(line)) el.style.lineHeight = `${line * factor}px`; }
        }, scale);
      }
      await page.waitForTimeout(200);
      await expect(page.getByRole('tab', { name: '本棚', exact: true })).toHaveAttribute('aria-selected', 'true');
    }
    async function shot(name) {
      await page.waitForTimeout(200);
      for (const img of await page.getByTestId('memory-bookshelf').locator('img').all()) {
        assert.ok(await img.evaluate(node => node.complete && node.naturalWidth > 0), `画像読込: ${name}`);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      assert.equal(overflow, false, name); assert.deepEqual(errors, [], name);
      await page.screenshot({ path: `${out}/${device}-${name}.png` });
      results.push({ device, name, width, height, overflow, errors: [...errors] });
    }
    for (const count of [0, 1, 5, 6, 7, 13]) {
      await open(count);
      const books = Math.ceil(count / 6);
      assert.equal(await page.getByTestId(/^shelf-book-\d+$/).count(), books);
      assert.equal(await page.getByTestId(/^shelf-row-\d+$/).count(), Math.ceil(books / 2));
      assert.equal(await page.getByRole('heading').count(), 1);
      await expect(page.getByRole('heading')).toHaveText('ひとつの旅が1ページになり、6つの旅で1冊の本ができあがるよ。');
      for (let volume = 1; volume <= books; volume++) {
        const bound = Math.min(6, count - (volume - 1) * 6);
        const book = page.getByTestId(`shelf-book-${volume}`);
        await expect(book).toContainText(`${bound} / 6 ページ`);
        const cover = page.getByTestId(`shelf-cover-${volume}`);
        assert.match(await cover.locator('img').getAttribute('src'), new RegExp(bound === 6 ? 'book-complete' : 'book-in-progress'));
        // 本の底（影を除く）と棚板の上面のずれを1px未満で検証する。
        const c = await cover.boundingBox(), b = await page.getByTestId(`shelf-board-${Math.ceil(volume / 2)}`).boundingBox();
        assert.ok(Math.abs(c.y + c.height * (bound === 6 ? .992987 : .977843) - (b.y + b.height * .45)) < 1);
        assert.ok(Math.abs(b.width / b.height - 1050 / 114) < .02);
      }
      await shot(`trips-${count}`);
      if (count === 13) { await page.getByTestId('shelf-row-2').scrollIntoViewIfNeeded(); await shot('trips-13-lower'); }
      if (count) {
        await page.getByTestId(`shelf-book-${books}`).click();
        await expect(page.getByTestId(`shelf-book-${books}`)).toHaveAttribute('aria-expanded', 'true');
        await expect(page.getByTestId('books-current')).toContainText(`${['一冊目', '二冊目', '三冊目'][books - 1]}の目次`);
        await expect(page.getByTestId('trip-timeline')).toContainText(`見本の旅${(books - 1) * 6 + 1}`);
        await expect(page.getByTestId(`shelf-selection-${books}`)).toHaveCSS('background-color', 'rgb(201, 30, 40)');
        await page.getByTestId('books-current').scrollIntoViewIfNeeded();
        if ([1, 7, 13].includes(count)) await shot(`contents-${count}`);
        await page.getByTestId(`shelf-book-${books}`).click();
        await expect(page.getByTestId('books-current')).toHaveCount(0);
      } else {
        await page.getByRole('button', { name: 'ホームで、旅を話そう', exact: true }).click();
        assert.deepEqual(await page.evaluate(() => globalThis.shelfReview.actions), ['register']);
      }
      await page.getByRole('button', { name: 'REMORIの底を読み取る', exact: true }).click();
      assert.ok((await page.evaluate(() => globalThis.shelfReview.actions)).includes('scan'));
    }
    for (const count of [0, 1, 5, 6, 7, 13]) {
      await open(count, 2);
      assert.equal(await page.getByTestId(/^shelf-row-\d+$/).count(), Math.ceil(count / 6));
      await shot(`large-${count}`);
      if (count) { await page.getByTestId(`shelf-row-${Math.ceil(count / 6)}`).scrollIntoViewIfNeeded(); await shot(`large-${count}-lower`); }
    }
    await open(0, 1, 'empty-owned');
    await expect(page.getByTestId('shelf-empty')).toBeVisible();
    await expect(page.getByRole('button', { name: 'ホームで、旅を話そう', exact: true })).toBeVisible();
    await shot('empty-owned');
    await open(4, 1, 'pending');
    await expect(page.getByTestId('shelf-book-1')).toContainText('1ページは準備中');
    await shot('pending');
    await page.getByTestId('shelf-book-1').click();
    await page.evaluate(() => globalThis.shelfReview.setBooks(6));
    await expect(page.getByTestId('shelf-cover-1').locator('img')).toHaveAttribute('src', /book-complete/);
    await expect(page.getByTestId('shelf-book-1')).toHaveAttribute('aria-expanded', 'true');
    await page.evaluate(() => globalThis.shelfReview.setBooks(0));
    await expect(page.getByTestId('books-current')).toHaveCount(0);
    await open(0, 1, 'unavailable');
    await page.getByRole('button', { name: 'もう一度、確かめる', exact: true }).click();
    await expect(page.getByTestId('shelf-empty')).toBeVisible();
    await page.close();
  }
} finally {
  await browser.close();
  await writeFile(`${out}/capture-results.json`, JSON.stringify({ renderer: 'Expo / React Native Web / Chromium。架空の旅。実機撮影ではない。大きい文字はレイアウト分岐とDOMの文字・行高2倍。', results }, null, 2) + '\n');
}
console.log(`${results.length}枚を描画、棚の配置・操作・画像読み込み・横はみ出し・例外を確認`);
