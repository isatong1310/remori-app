import { chromium, expect } from '@playwright/test';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const out = fileURLToPath(new URL('../review/1030_06/', import.meta.url));
const frames = await mkdtemp(join(tmpdir(), 'remori-1030-06-'));
const port = process.env.REVIEW_PORT ?? 8126;
await mkdir(`${out}/motion`, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const checks = [], errors = [];

const snapshot = page => page.evaluate(() => {
  const byId = id => document.querySelector(`[data-testid="${id}"]`);
  const opacity = el => el ? Number(getComputedStyle(el).opacity) : 0;
  const body = byId('home-remori-motion') ?? byId('remori-actor-motion');
  const expression = byId('home-remori-expression') ?? byId('remori-actor-expression');
  const photo = byId('shelve-page');
  return {
    body: body ? getComputedStyle(body).transform : '',
    expression: opacity(expression),
    blink: [opacity(byId('home-remori-blink-0') ?? byId('remori-actor-blink-0')), opacity(byId('home-remori-blink-1') ?? byId('remori-actor-blink-1'))],
    photo: photo ? getComputedStyle(photo).transform : '',
    photoOpacity: opacity(photo),
    loading: byId('remori-actor-motion') ? getComputedStyle(byId('remori-actor-motion')).transform : '',
  };
});

try {
  for (const [device, width, height, top, bottom] of [['iphone', 390, 844, 44, 34], ['android', 412, 915, 24, 24]]) {
    if (process.env.REVIEW_DEVICE && device !== process.env.REVIEW_DEVICE) continue;
    for (const [mode, screen, target, seconds] of [
      ['home', 'home-remori-home', 'home-remori-motion', 19],
      ['ear', 'home-remori-shelf', 'remori-actor-motion', 19],
      ['bound', 'home-remori-bound', 'shelve-page', 8],
      ['talk', 'talk-live', 'remori-actor-motion', 6],
      ['loading', 'home-remori-loading', 'remori-actor-motion', 19],
    ]) {
      if (process.env.REVIEW_MODES && !process.env.REVIEW_MODES.split(',').includes(mode)) continue;
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'no-preference' });
      page.on('pageerror', error => errors.push(error.message));
      await page.clock.install({ time: new Date('2026-10-30T03:00:00Z') });
      await page.goto(`http://localhost:${port}/review?screen=${screen}&safeTop=${top}&safeBottom=${bottom}`, { waitUntil: 'networkidle' });
      await expect(page.getByTestId('startup-screen')).toBeHidden();
      await expect(page.getByTestId(target).first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 500));
      if (mode === 'talk') await page.getByRole('button', { name: 'REMORIにさわる', exact: true }).click();
      const dir = join(frames, `${device}-${mode}`);
      await mkdir(dir);
      const samples = [];
      for (let i = 0; i < seconds * 8; i++) {
        samples.push(await snapshot(page));
        if (mode === 'home' && samples.at(-1).blink[1] > .95) await page.screenshot({ path: `${out}/motion/${device}-home-blink.png` });
        await page.screenshot({ path: join(dir, `${String(i).padStart(3, '0')}.png`) });
        await page.clock.runFor(125);
      }
      expect(new Set(samples.map(sample => JSON.stringify(sample))).size).toBeGreaterThan(1);
      expect(samples.some(sample => sample.expression > .5)).toBe(true);
      if (['home', 'ear', 'loading'].includes(mode)) expect(samples.some(sample => sample.blink[1] > .5)).toBe(true);
      if (mode === 'home' || mode === 'ear' || mode === 'loading') {
        // 手・角・まばたきの間は体が静止し、同時に違うコマを重ねない。
        for (const sample of samples) {
          if (sample.expression > .001 || sample.blink.some(value => value > .001)) expect(sample.body).toBe('matrix(1, 0, 0, 1, 0, 0)');
          if (sample.expression > .001) expect(sample.blink).toEqual([0, 0]);
        }
      }
      if (mode === 'bound') {
        for (const sample of samples.filter(sample => sample.expression > .001)) {
          expect(sample.photo).toBe('matrix(1, 0, 0, 1, 0, 0)');
          expect(sample.photoOpacity).toBe(1);
        }
      }
      execFileSync('ffmpeg', ['-y', '-framerate', '8', '-i', join(dir, '%03d.png'), '-vf', 'split[a][b];[a]palettegen[p];[b][p]paletteuse', '-loop', '0', `${out}/motion/${device}-${mode}.gif`], { stdio: 'pipe', windowsHide: true });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.clock.runFor(400);
      const first = await snapshot(page);
      await page.clock.runFor(20000);
      expect(await snapshot(page)).toEqual(first);
      expect(first.expression).toBe(mode === 'bound' ? 1 : 0);
      expect(first.blink).toEqual([0, 0]);
      await page.screenshot({ path: `${out}/after/${device}-${mode}-reduced.png` });
      checks.push({ device, mode, seconds, states: new Set(samples.map(sample => JSON.stringify(sample))).size, reducedMotion: '20秒間静止', nonOverlapping: true });
      await writeFile(`${out}/motion-results${process.env.REVIEW_DEVICE ? `-${process.env.REVIEW_DEVICE}` : ''}${process.env.REVIEW_MODES ? '-partial' : ''}.json`, JSON.stringify({ renderer: 'Expo Web / Chromium。実機ではない。時計を125msずつ進めて8fpsで描画。', checks, errors }, null, 2));
      console.log(`${device}/${mode}: 動き・順序・動きを減らす設定 OK`);
      await page.close();
    }
  }
  expect(errors).toEqual([]);
} finally { await browser.close(); }
