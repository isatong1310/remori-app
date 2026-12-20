import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const before = process.argv.includes('--before');
const phase = before ? 'before' : 'after';
const base = 'http://localhost:8093';
const out = new URL(`../review/1017_07/${phase}/`, import.meta.url);
await mkdir(out, { recursive: true });
const server = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/expo/bin/cli', import.meta.url)), 'start', '--web', '--port', '8093', '--max-workers', '2'], { env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' }, stdio: 'pipe', windowsHide: true });
server.stderr.on('data', d => process.stderr.write(d));
let browser;
const deadline = setTimeout(() => { server.kill(); process.exit(1); }, 8 * 60_000);
try {
  for (let i = 0; i < 180; i++) { try { if ((await fetch(base)).ok) break; } catch {} if (server.exitCode !== null) throw Error('Expo終了'); await new Promise(r => setTimeout(r, 500)); }
  browser = await chromium.launch({ channel: process.platform === 'win32' && !process.env.CHROMIUM_PATH ? 'msedge' : undefined, executablePath: process.env.CHROMIUM_PATH });
  const page = await browser.newPage({ viewport: { width: 375, height: 667 }, locale: 'ja-JP', reducedMotion: 'reduce' });
  const errors = [], external = [], results = [];
  page.on('pageerror', e => errors.push(e.stack || e.message));
  // モックで外部に接続しない。地図・写真の見本もローカルのものだけ。
  await page.route('**/*', route => {
    const url = route.request().url();
    if (/^https?:/.test(url) && !url.startsWith(base)) { external.push(url); return route.abort(); }
    return route.continue();
  });
  async function open(screen, scale = 1) {
    await page.goto(`${base}/review?screen=${screen}&textScale=${scale}`);
    await page.getByRole('button').first().waitFor({ timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(250);
    if (scale > 1) await page.evaluate(scale => {
      // React Native WebはOS文字倍率を反映しないため、全Text/Inputを同じ倍率で描画する。
      const rows = [...document.querySelectorAll('[class*="css-text"],input,textarea')].map(el => ({ el, style: getComputedStyle(el) })).map(({el, style}) => ({el, font: parseFloat(style.fontSize), line: parseFloat(style.lineHeight)}));
      rows.forEach(({el, font, line}) => { el.style.fontSize = `${font * scale}px`; if (Number.isFinite(line)) el.style.lineHeight = `${line * scale}px`; });
    }, scale);
  }
  async function reach(locator, name) {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    const size=page.viewportSize();
    assert.ok(box && box.y >= 0 && box.y + box.height <= size.height+1 && box.x >= 0 && box.x + box.width <= size.width+1, JSON.stringify({ name, box }));
    await page.screenshot({ path: fileURLToPath(new URL(`${name}-controls.png`, out)) });
  }
  for (const [screen, scale] of [['hello',1],['code',3.2],['book-confirm',2],['09',2],['10',2],['12',2],['17',2],['relink-home',2],['relink-confirm',2],['account-delete',2],...(!before?[['13',3.2]]:[])]) {
    await open(screen, scale);
    const name = `${screen}-${scale}x`;
    await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, out)) });
    const snapshot = await page.locator('body').ariaSnapshot();
    await writeFile(new URL(`${name}.aria.txt`, out), snapshot + '\n');
    results.push({ screen, scale, unnamedButtons: await page.getByRole('button', { name: '', exact: true }).count() });
    if (!before) {
      const targets = {
        code: page.getByRole('button',{name:'ログインする',exact:true}),
        'book-confirm':page.getByRole('button',{name:'この本を、自分のものに',exact:true}),
        '09':page.getByRole('button',{name:'この日で、次へ',exact:true}),
        '10':page.getByRole('button',{name:'次へ',exact:true}),
        '12':page.getByRole('button',{name:'この旅で、はじめる',exact:true}),
        '17':page.getByRole('button',{name:'合ってる',exact:true}),
        'relink-home':page.getByRole('link',{name:'本をなくしたとき',exact:true}),
        'relink-confirm':page.getByRole('button',{name:'つなぎ直す',exact:true}),
        'account-delete':page.getByRole('button',{name:'アカウントを消す',exact:true}),
      };
      if(targets[screen]) await reach(targets[screen],name);
    }
  }
  await open('talk-partial');
  await page.getByRole('textbox', { name: 'REMORIに話す' }).fill('海で、ゆっくり話せた。');
  await page.getByRole('button', { name: '話す', exact: true }).click();
  await page.getByRole('button', { name: 'もう一度、確かめる', exact: true }).waitFor();
  await page.screenshot({ path: fileURLToPath(new URL('chat-interrupted.png', out)) });
  if (!before) {
    assert.equal(await page.getByRole('textbox', { name: 'REMORIに話す' }).isEditable(), false);
    await page.getByRole('button', { name: 'もう一度、確かめる', exact: true }).click();
    await page.getByRole('textbox', { name: 'REMORIに話す' }).waitFor();
    assert.ok(await page.getByRole('textbox', { name: 'REMORIに話す' }).isEditable());
    assert.ok(results.every(r => r.unnamedButtons === 0), JSON.stringify(results));
    await open('code'); await page.keyboard.press('Escape');
    await page.getByRole('textbox',{name:'メールアドレス',exact:true}).waitFor();
    await page.keyboard.press('Escape'); await page.getByRole('button',{name:'ぼくと、はじめよう'}).waitFor();
    await open('12'); await page.getByRole('textbox',{name:'旅の名前',exact:true}).fill('戻っても残る旅');
    await page.getByRole('heading').first().click();
    await page.keyboard.press('Escape'); await page.getByRole('textbox',{name:'地名で探す',exact:true}).waitFor();
    await page.getByRole('button',{name:'この場所で、次へ'}).click();
    assert.equal(await page.getByRole('textbox',{name:'旅の名前',exact:true}).inputValue(),'戻っても残る旅');
    await open('book-confirm'); await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'REMORIにタッチする'}).waitFor();
    await page.setViewportSize({width:390,height:844}); await open('relink-home');
    assert.ok(await page.getByTestId('home-fixed').evaluate(el=>el.scrollHeight<=el.clientHeight+1),'通常文字のホームは一画面');
    await page.getByRole('link',{name:'本をなくしたとき'}).click();
    await page.getByRole('button',{name:'つなぎ直す旅をえらぶ'}).waitFor();
    await open('13',3.2);
    await page.getByRole('button',{name:'2番目を動かす',exact:true}).click();
    await page.getByRole('button',{name:'前へ',exact:true}).locator('div').evaluate(el=>{el.style.fontSize='38.4px';el.style.lineHeight='87.04px';});
    await reach(page.getByRole('button',{name:'前へ',exact:true}),'photo-move-3.2x');
  }
  if (!before) assert.deepEqual(errors, []);
  // relinkの写真は既存見本の相対URLなので本番リクエストにはならない。
  assert.deepEqual(external, []);
  await writeFile(new URL('manifest.json', out), JSON.stringify({ phase, viewport: '375x667', scaleMethod: 'ReviewTextScale + Web Text/Input倍率（OS実測ではない）', errors, external, results }, null, 2) + '\n');
  console.log(`${phase}: 文字拡大・読み上げツリー・通信中断を記録`);
} finally { clearTimeout(deadline); await browser?.close(); server.kill(); }
