import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const phase = process.argv.includes('--before') ? 'before' : 'after';


const base = 'http://localhost:8098';
const out = new URL(`../review/1025_02/${phase}/`, import.meta.url);
// 終了する検証の子プロセスとしてのみ起動し、成功・失敗とも終了させる。
const server = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/expo/bin/cli', import.meta.url)), 'start', '--web', '--port', '8098', '--max-workers', '2'], {
  windowsHide: true, stdio: 'pipe', env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' },
});
server.stdout.on('data', () => {});
server.stderr.on('data', data => process.stderr.write(data));
let browser;
const screenshots = [], errors = [], external = [], checks = [];
try {
  await mkdir(out, { recursive: true });
  let ready = false;
  for (let i = 0; i < 180; i++) {
    try { if ((await fetch(base, { signal: AbortSignal.timeout(2000) })).ok) { ready = true; break; } } catch {}
    if (server.exitCode !== null) throw Error('Expoが終了しました');
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.ok(ready, 'Expoの起動');
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || (process.platform === 'linux' ? '/usr/bin/chromium' : undefined), channel: process.platform === 'win32' ? 'msedge' : undefined, args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ja-JP', reducedMotion: 'reduce' });
  await page.clock.setFixedTime(new Date('2026-10-23T03:00:00Z'));
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (/^https?:/.test(url) && !url.startsWith(`${base}/`)) { external.push(url); return route.abort(); }
    return route.continue();
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const scaleText = async scale => {
    if (scale === 1) return;
    await page.evaluate(scale => {
      // WebはOSのDynamic Typeを持たないため、既存の見本と同じ方法で文字を拡大する。
      const rows = [...document.querySelectorAll('[class*="css-text"],input,textarea')].filter(el => !el.dataset.uxScaled).map(el => ({ el, font: parseFloat(getComputedStyle(el).fontSize), line: parseFloat(getComputedStyle(el).lineHeight) }));
      for (const { el, font, line } of rows) { el.dataset.uxScaled = 'true'; el.style.fontSize = `${font * scale}px`; if (Number.isFinite(line)) el.style.lineHeight = `${line * scale}px`; }
    }, scale);
  };
  const open = async (screen, scale = 1) => {
    await page.goto(`${base}/review?screen=${screen}&textScale=${scale}`);
    await page.locator('[role="button"], [role="tab"], input').first().waitFor({ timeout: 60000 });
    // 本体が裏に描画されても起動画面は残るため、覆いが外れるまで待つ。
    await page.getByTestId('startup-screen').waitFor({ state: 'hidden', timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    await scaleText(scale);
  };
  const shot = async name => {
    await page.getByTestId('startup-screen').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => [...document.images].every(image => image.complete));
    await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, out)) }); screenshots.push(name);
  };
  const reach = async locator => {
    await locator.scrollIntoViewIfNeeded();
    const visible = await locator.evaluate(el => {
      const box = el.getBoundingClientRect();
      let left = 0, top = 0, right = innerWidth, bottom = innerHeight;
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent), rect = parent.getBoundingClientRect();
        if (['auto', 'scroll', 'hidden'].includes(style.overflowY)) { top = Math.max(top, rect.top); bottom = Math.min(bottom, rect.bottom); }
        if (['auto', 'scroll', 'hidden'].includes(style.overflowX)) { left = Math.max(left, rect.left); right = Math.min(right, rect.right); }
      }
      return box.left >= left - 1 && box.top >= top - 1 && box.right <= right + 1 && box.bottom <= bottom + 1;
    });
    assert.ok(visible, '操作をスクロール領域の内側まで表示できる');
  };
  for (const [width, height] of [[390, 844], [375, 667]]) {
    await page.setViewportSize({ width, height });
    for (const mode of ['locked', 'locked-empty', 'me']) {
      await open(`ux-${mode}`); await shot(`${mode}-${width}`);
      if (mode === 'me') {
        const how = button('旅の思い出を残す'); await reach(how);
        if (phase === 'after') {
          assert.equal(await how.getAttribute('aria-expanded'), 'false');
          await reach(button('行った場所を見る')); await shot(`me-howto-${width}`);
          await how.click(); assert.equal(await how.getAttribute('aria-expanded'), 'true');
          await reach(button('本へ'));
          await shot(`me-expanded-${width}`); await how.click();
          assert.equal(await how.getAttribute('aria-expanded'), 'false');
        }
      } else if (phase === 'after') {
        assert.equal(await page.getByText('開いてから30分たつと、また閉じるよ。').count(), 0);
        assert.equal(await page.getByTestId('now-card').count(), 0);
        await reach(button('REMORIの底を読み取る'));
        if (width === 375) await shot('locked-action-375');
      }
    }
  }
  if (phase === 'after') {
    await page.setViewportSize({ width: 320, height: 568 });
    for (const mode of ['locked', 'me']) { await open(`ux-${mode}`, 2); await shot(`${mode}-large`); }
    await button('旅の思い出を残す').click(); await scaleText(2); await reach(button('本へ')); await shot('me-large-expanded');
    for (const scene of ['ux-books', 'ux-map', 'ux-now', 'ux-intro', 'email', '09', '13', 'final-talk', '19', '23-failed']) {
      await page.setViewportSize({ width: 390, height: 844 }); await open(scene); await shot(`audit-${scene}`);
      if (scene === 'final-talk') {
        assert.equal(await button('これまでの話').count(), 1);
        await button('これまでの話').click();
        assert.equal(await button('これまでの話').getAttribute('aria-expanded'), 'true');
        assert.equal(await page.getByRole('progressbar', { name: '結ぶまで' }).count(), 0);
      }
    }
    // 期限切れ後に遅れて届く中身を表示しないことを本番のRuntimeで確認。
    await open('ux-runtime-home-error'); await page.getByRole('alert').waitFor();
    await page.evaluate(() => { globalThis.uxReview.delay = 1000; });
    await button('もう一度、確かめる').click();
    await page.evaluate(() => globalThis.uxReview.expire());
    await button('REMORIの底を読み取る').waitFor(); await page.waitForTimeout(1200);
    assert.equal(await page.getByTestId('now-card').count(), 0);
    checks.push('使い方の開閉・遷移入口・320幅文字2倍・期限切れ後の中身非表示・主要画面見直し');
  }
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  await writeFile(new URL('validation.json', out), JSON.stringify({ renderer: 'Expo Web / Chromium', nativeDevice: false, phase, screenshots, checks, errors, external }, null, 2) + '\n');
  console.log(`完了: ${screenshots.length}枚`);
} finally {
  await browser?.close(); server.kill('SIGTERM');
}
