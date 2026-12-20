// 正式な絵が届くまで、既存のnormal.webpと仮の両腕を同じキャンバスに描画する。
// 新しいキャラクターの絵は作らず、4枚を同名で差し替えられるようにしておく。
import { chromium } from '@playwright/test';
import { mkdir, readFile, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const assets = new URL('../assets/remori/', import.meta.url);
await mkdir(new URL('sign/', assets), { recursive: true });
const source = (await readFile(new URL('normal.webp', assets))).toString('base64');
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
try {
  const page = await browser.newPage({ viewport: { width: 560, height: 576 }, deviceScaleFactor: 1 });
  await page.setContent(`<style>body{margin:0}svg{position:absolute;top:-6.6px;width:560px;height:329.4px}img{position:absolute;top:16.5px;width:560px;height:560px}</style>
    <svg viewBox="0 0 170 100"><path d="M44 98 Q4 84 6 12 Q4 0 14 0 Q24 0 23 12 L25 59 Q27 74 53 78 Z M126 98 Q166 84 164 12 Q166 0 156 0 Q146 0 147 12 L145 59 Q143 74 117 78 Z" fill="#eee8dc" stroke="#d8d0c2" stroke-width="1.5"/></svg>
    <img src="data:image/webp;base64,${source}" />`);
  await page.waitForFunction(() => document.images[0].complete);
  await page.screenshot({ path: fileURLToPath(new URL('sign/hold-1.png', assets)), omitBackground: true });
  await copyFile(new URL('sign/hold-1.png', assets), new URL('sign/hold-2.png', assets));
  await copyFile(new URL('sign/hold-1.png', assets), new URL('sign/hold-3.png', assets));
  await page.locator('svg').evaluate(element => element.remove());
  await page.screenshot({ path: fileURLToPath(new URL('sign/relief.png', assets)), omitBackground: true });
} finally {
  await browser.close();
}
