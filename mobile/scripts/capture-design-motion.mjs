import { chromium, expect } from '@playwright/test';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const out = fileURLToPath(new URL('../review/1030_03/', import.meta.url));
const frames = await mkdtemp(join(tmpdir(), 'remori-1030-03-motion-'));
await mkdir(`${out}/motion`, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const checks = [], errors = [];
try {
  for (const [device, width, height, top, bottom] of [['iphone', 390, 844, 44, 34], ['android', 412, 915, 24, 24]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'no-preference' });
    page.on('pageerror', error => errors.push(error.message));
    for (const [mode, target] of [['home', 'home-remori-motion'], ['shelf', 'remori-actor-motion'], ['bound', 'shelve-page'], ['loading', 'loading-page-turn']]) {
      const dir = join(frames, `${device}-${mode}`);
      await mkdir(dir);
      await page.goto(`http://localhost:8108/review?screen=home-remori-${mode}&safeTop=${top}&safeBottom=${bottom}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId(target).first()).toBeVisible();
      await expect(page.getByTestId('startup-screen')).toBeHidden();
      const states = new Set();
      for (let i = 0; i < 56; i++) {
        states.add(await page.getByTestId(target).first().evaluate(el => JSON.stringify([getComputedStyle(el).transform, getComputedStyle(el).opacity, [...el.querySelectorAll('img')].map(image => getComputedStyle(image.parentElement).opacity)])));
        await page.screenshot({ path: join(dir, `${String(i).padStart(3, '0')}.png`) });
        await page.waitForTimeout(125);
      }
      expect(states.size).toBeGreaterThan(1);
      execFileSync('ffmpeg', ['-y', '-framerate', '8', '-i', join(dir, '%03d.png'), '-vf', 'split[a][b];[a]palettegen[p];[b][p]paletteuse', '-loop', '0', `${out}/motion/${device}-${mode}.gif`], { stdio: 'pipe', windowsHide: true });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForTimeout(350);
      const first = await page.getByTestId(target).first().evaluate(el => [getComputedStyle(el).transform, getComputedStyle(el).opacity]);
      await page.waitForTimeout(1200);
      const last = await page.getByTestId(target).first().evaluate(el => [getComputedStyle(el).transform, getComputedStyle(el).opacity]);
      expect(last).toEqual(first);
      if (mode === 'loading') {
        expect(await page.getByTestId('remori-actor-motion').evaluate(el => getComputedStyle(el).transform)).toBe('matrix(1, 0, 0, 1, 0, 0)');
      }
      await page.screenshot({ path: `${out}/after/${device}-${mode}-reduced.png` });
      checks.push(`${device}/${mode}: 動き${states.size}状態を記録、設定を途中で「減らす」にすると静止`);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    }
    await page.close();
  }
  expect(errors).toEqual([]);
  await writeFile(`${out}/motion-results.json`, JSON.stringify({ checks, errors, renderer: 'Expo Web / Chromium。実機ではない。', frames }, null, 2));
  console.log(checks.join('\n'));
} finally { await browser.close(); }
