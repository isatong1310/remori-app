import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const base = 'http://localhost:8091', out = new URL('../review/1017_06/', import.meta.url);
const phase = Number(process.env.RELINK_REVIEW_PHASE || 2);
const server = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/expo/bin/cli', import.meta.url)), 'start', '--web', '--port', '8091'], { env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' }, stdio: 'pipe', windowsHide: true });
server.stderr.on('data', d => process.stderr.write(d));
let browser;
try {
  for (let i = 0; i < 120; i++) { try { if ((await fetch(base)).ok) break; } catch {} if (server.exitCode !== null) throw Error('Expo終了'); await new Promise(r => setTimeout(r, 500)); }
  browser = await chromium.launch({ channel: process.platform === 'win32' && !process.env.CHROMIUM_PATH ? 'msedge' : undefined, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ja-JP', reducedMotion: 'reduce' });
  const page = await context.newPage(), canvasPage = await context.newPage();
  await page.bringToFront();
  page.setDefaultTimeout(30000);
  const reference = (await readFile(new URL('reference.png', out))).toString('base64');
  // 正の絵の写真を、開発見本の中だけで使う。本番の写真はhome APIから受け取る。
  for (let i = 0; i < 3; i++) {
    const png = await canvasPage.evaluate(async ({ reference, i }) => {
      const image = new Image(); image.src = `data:image/png;base64,${reference}`; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = 88; canvas.height = 88;
      const scale = image.width / 2048;
      canvas.getContext('2d').drawImage(image, 733 * scale, [371, 500, 626][i] * scale, 71 * scale, 71 * scale, 0, 0, 88, 88);
      return canvas.toDataURL().split(',')[1];
    }, { reference, i });
    await page.route(`**/review/relink-photo-${i + 1}.png`, route => route.fulfill({ contentType: 'image/png', body: Buffer.from(png, 'base64') }));
  }
  const errors = [], external = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(base)) external.push(r.url()); });
  const shot = async name => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every(i => i.complete));
    await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, out)) });
  };
  const open = async screen => { await page.goto(`${base}/review?screen=${screen}`); await page.getByText(screen === 'relink-home' ? 'おかえり。' : ['relink-scan','relink-android'].includes(screen) ? 'REMORI' : '本をなくしたとき', { exact: true }).first().waitFor(); await page.evaluate(() => document.fonts.ready); };
  const screens = ['relink-home', 'relink-intro', 'relink-list', ...(phase === 2 ? ['relink-scan', 'relink-confirm', 'relink-done'] : [])];
  for (const [width, height] of [[390,844],[375,667]]) {
    await page.setViewportSize({ width, height });
    for (const [i, screen] of screens.entries()) {
      await open(screen);
      if (i === 0) {
        const link = await page.getByRole('link', { name: '本をなくしたとき' }).boundingBox();
        assert.ok(link.height >= 44 && link.width >= 180 && link.y + link.height <= height - 34, JSON.stringify({width,height,link}));
        assert.ok(await page.getByTestId('home-fixed').evaluate(el => el.scrollHeight <= el.clientHeight + 1), 'ホームは一画面');
      }
      assert.equal(await page.locator('video,a[href*="/p/"]').count(), 0);
      if (screen === 'relink-done') {
        const position = await page.getByTestId('relink-position').boundingBox(), next = await page.getByRole('button',{name:'つぎの旅をつなぎ直す'}).boundingBox();
        assert.ok(position.y+position.height<=next.y,'完了のページ番号までスクロールなしで見える');
      }
      const name = `0${i + 1}-${screen.replace('relink-', '')}-${width}x${height}`;
      await shot(name);
      const actual = (await readFile(new URL(`${name}.png`, out))).toString('base64');
      const png = await canvasPage.evaluate(async ({ reference, actual, i, width, height }) => {
        const load = async data => { const img = new Image(); img.src = `data:image/png;base64,${data}`; await img.decode(); return img; };
        const [left, right] = await Promise.all([load(reference), load(actual)]);
        const canvas = document.createElement('canvas'); canvas.width = 390 + width; canvas.height = 844;
        const ctx = canvas.getContext('2d'), scale = left.width / 2048;
        ctx.fillStyle = '#fffefc'; ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(left, [32,366,700,1034,1368,1702][i]*scale,166*scale,314*scale,681*scale,0,0,390,844);
        ctx.drawImage(right,390,0,width,height); return canvas.toDataURL().split(',')[1];
      }, { reference, actual, i, width, height });
      await writeFile(new URL(`compare-0${i+1}-${width}x${height}.png`,out),Buffer.from(png,'base64'));
    }
  }
  await open('relink-home'); await page.getByRole('link',{name:'本をなくしたとき'}).click();
  await page.getByRole('button',{name:'つなぎ直す旅をえらぶ'}).click();
  await page.getByRole('heading',{name:'つなぎ直す旅をえらぶ'}).waitFor();
  await open('relink-list');
  assert.ok(await page.getByRole('button',{name:'海まで、ふたりで。、つなぎ直し済み'}).isDisabled());
  const requests = async () => JSON.parse(await page.getByTestId('relink-review-requests').getAttribute('aria-label'));
  if (phase === 2) {
    await page.setViewportSize({width:390,height:844});
    await open('relink-flow');
    await page.getByRole('button',{name:'川井キャンプ場の旅',exact:true}).click();
    await page.getByRole('button',{name:'つなぎ直す',exact:true}).waitFor();
    assert.equal((await requests()).length,0,'読み取りだけではPOSTしない');
    await page.getByText('新しいページ',{exact:true}).waitFor();
    assert.equal(await page.getByTestId('relink-position').count(),0);
    await shot('05-confirm-unknown');
    await page.getByRole('button',{name:'つなぎ直す',exact:true}).evaluate(button=>{button.click();button.click();button.click();});
    assert.ok(await page.getByRole('button',{name:'やめる',exact:true}).isDisabled(),'送信中は戻らない');
    await page.getByRole('heading',{name:'つなぎ直したよ。'}).waitFor();
    const sent=await requests();assert.equal(sent.length,1);
    assert.deepEqual(sent[0].body,{fromPageId:'old-page-1',toPageId:'new-page-3'});
    assert.equal(sent[0].headers.authorization,'Bearer review-token');
    assert.equal(sent[0].headers['x-remori-open'],'review-proof');
    assert.equal(await page.getByTestId('relink-position').innerText(),'新しい本の 03 ページ');
    assert.equal(await page.getByTestId('relink-happy').evaluate(el=>new DOMMatrixReadOnly(getComputedStyle(el).transform).m42),0,'動きを減らす設定では動かない');
    await page.getByRole('button',{name:'つぎの旅をつなぎ直す'}).click();
    assert.ok(await page.getByRole('button',{name:'川井キャンプ場の旅、つなぎ直し済み'}).isDisabled());
    assert.ok(await page.getByRole('button',{name:'京都を歩いた日',exact:true}).isEnabled());
    await shot('03-list-after-success');
    await open('relink-unknown'); await page.getByRole('button',{name:'つなぎ直す',exact:true}).click();
    await page.getByRole('heading',{name:'つなぎ直したよ。'}).waitFor(); assert.equal(await page.getByTestId('relink-position').count(),0);await shot('06-done-unknown');
    for(const [code,message] of Object.entries({PAGE_USED:'このページには、もう別の旅が入っているよ。',OTHER_OWNER:'このページは、ほかの人の本だよ。',UNLINKED:'この本は、先にページにタッチして、自分の本にしてね。',NO_ROOM:'このページを入れられる本がないよ。新しい本のページにタッチしてね。',MISSING:'このページは見つからないよ。',NOT_OPENED:'ぼくの底に、もう一度タッチしてね。',SIGNED_OUT:'先にログインしてね'})) {
      await open(`relink-error-${code}`);await page.getByRole('button',{name:'つなぎ直す',exact:true}).click();
      await page.getByRole('alert').filter({hasText:message}).waitFor();
      assert.equal(await page.getByRole('heading',{name:'つなぎ直したよ。'}).count(),0);
      assert.equal((await requests()).length,1);
      if(!['NOT_OPENED','SIGNED_OUT'].includes(code)) {
        await page.getByRole('button',{name:'新しいページにタッチする'}).waitFor();
        await shot(`error-${code}`);
        await page.getByRole('button',{name:'やめる',exact:true}).click();
        assert.ok(await page.getByRole('button',{name:'川井キャンプ場の旅',exact:true}).isEnabled());
        assert.equal(await page.getByText('✓ つなぎ直し済み',{exact:true}).count(),0);
      } else { await shot(`error-${code}`);assert.equal(await page.getByRole('button',{name:'つなぎ直す',exact:true}).count(),0); }
    }
    for(const [screen,message] of [['relink-wrong-tag','新しい本のページに、タッチしてね。'],['relink-same-page','同じページだよ。新しいページにタッチしてね。']]) {
      await open(screen);await page.getByRole('button',{name:'川井キャンプ場の旅',exact:true}).click();
      await page.getByRole('alert').filter({hasText:message}).waitFor();assert.equal((await requests()).length,0);
      await page.getByRole('button',{name:'やめる',exact:true}).click();await page.getByRole('heading',{name:'つなぎ直す旅をえらぶ'}).waitFor();
    }
    await open('relink-cancel');await page.getByRole('button',{name:'川井キャンプ場の旅',exact:true}).click();
    await page.getByRole('button',{name:'やめる',exact:true}).click();await page.waitForTimeout(1100);
    await page.getByRole('heading',{name:'つなぎ直す旅をえらぶ'}).waitFor();assert.equal((await requests()).length,0);
    await open('relink-android');await page.getByText('Androidの背面のまんなかを、',{exact:false}).waitFor();await shot('04-scan-android');
    await open('relink-empty');await page.getByText('つなぎ直す旅は、まだないよ。',{exact:true}).waitFor();await shot('03-list-empty');
    await open('relink-long');await shot('03-list-long');
    assert.ok(await page.getByTestId('relink-scroll').evaluate(el=>el.scrollHeight>el.clientHeight),'長い一覧はスクロール');
    await page.emulateMedia({reducedMotion:'no-preference'});await open('relink-done');await page.bringToFront();await page.waitForTimeout(1000);
    await page.waitForFunction(()=>Math.round(new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-testid="relink-happy"]')).transform).m42)===0,undefined,{timeout:5000});
    assert.equal(await page.getByTestId('relink-happy').evaluate(el=>Math.round(new DOMMatrixReadOnly(getComputedStyle(el).transform).m42)),0,'600msの動きが終わって戻る');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto(`${base}/relink`);await page.getByRole('button',{name:'ぼくと、はじめよう',exact:true}).waitFor();
    assert.equal(await page.getByRole('heading',{name:'つなぎ直す旅をえらぶ'}).count(),0,'ログインなしの直URLで一覧を見せない');
  }
  await page.goto(`${base}/review?screen=home-locked`); assert.equal(await page.getByRole('link',{name:'本をなくしたとき'}).count(),0);
  assert.deepEqual(errors,[]); assert.deepEqual(external,[]);
  await writeFile(new URL('manifest.json',out),JSON.stringify({phase,sizes:['390x844','375x667'],errors,external,checks:['ホーム一画面・180×44px入口','閉じたホームに入口なし','説明から一覧へ','中身へのリンクなし','読むだけではPOSTなし','確認連打でもPOSTは一回','送信中は戻る操作を止める','本文とBearerとREMORIのしるし','成功後だけ印・別の旅は選択可能','番号不明は確認も完了も番号なし','エラー7種類は原文・失敗を完了扱いしない','底・同じページは送信なし','スキャン取消後の遅い応答を無視','Androidの案内','空一覧・写真なし・長文','軽減設定と完了アニメーション','ログインなしの直URLは一覧を開かない']},null,2)+'\n');
  console.log(`つなぎ直し①${phase === 2 ? '②' : ''}：画面・操作・左右比較を確認`);
} finally { await browser?.close(); server.kill(); }
