import { readFile, writeFile } from 'node:fs/promises';

// Expoの180pt正方形に収まる同じロゴ。旧起動素材の準備コマンドからも共通で呼ぶ。
export async function renderStartupSplash(browser) {
  const page = await browser.newPage({ viewport: { width: 720, height: 720 }, deviceScaleFactor: 1 });
  try {
    const logo = await readFile(new URL('../assets/remori/logo.webp', import.meta.url));
    await page.setContent(`<style>html,body{margin:0;background:transparent}img{width:720px;height:720px;object-fit:contain;display:block}</style><img src="data:image/webp;base64,${logo.toString('base64')}">`);
    await page.locator('img').evaluate(image => image.decode());
    const png = await page.screenshot({ omitBackground: true });
    await writeFile(new URL('../assets/splash.png', import.meta.url), png);
    return png;
  } finally { await page.close(); }
}
