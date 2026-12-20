import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
const out = new URL('../review/1029_03/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const mode of process.argv.slice(2).length ? process.argv.slice(2) : ['register', 'touch', 'books', 'locked', 'loading']) {
    await page.goto(`http://localhost:8093/review?screen=single-${mode.replace(/-large$/, '')}&safeTop=44&safeBottom=24&textScale=${mode.endsWith('-large') ? 2 : 1}`, { waitUntil: 'networkidle', timeout: 120000 });
    if (mode !== 'loading') await page.getByTestId('skeleton-home').waitFor({ state: 'hidden' }).catch(() => {});
    if (mode !== 'startup') await page.getByTestId('startup-screen').waitFor({ state: 'hidden' });
    if (mode === 'intro') { await page.getByRole('button', { name: 'つぎへ', exact: true }).click(); await page.getByRole('button', { name: 'つぎへ', exact: true }).click(); }
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${out}/${mode}.png`, fullPage: true });
  }
  if (errors.length) throw new Error(errors.join('\n'));
} finally { await browser.close(); }
