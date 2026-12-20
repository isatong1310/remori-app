// 開発用Webを起動し、本番と同じ画面部品にNFCの見本を渡して390pxで撮る。
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const base = 'http://localhost:8087';
const server = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/expo/bin/cli', import.meta.url)), 'start', '--web', '--port', '8087'], { env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' }, stdio: 'pipe', detached: process.platform !== 'win32', windowsHide: true });
server.stdout.on('data', (data) => { if (String(data).includes('Bundled')) process.stdout.write(data); });
server.stderr.on('data', (data) => process.stderr.write(data));
let browser;
try {
  let ready = false;
  for (let i = 0; i < 120; i++) {
    try { ready = (await fetch(base)).ok; } catch {}
    if (ready) break;
    if (server.exitCode !== null) throw new Error('Expo server exited');
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  assert.ok(ready, 'Expo Webが起動する');
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined), args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ja-JP', reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-10-17T00:00:00Z'));
  const errors = [];
  const external = [];
  const consoleErrors = [];
  page.on('console', message => { if (message.type() === 'error' && /Received.*non-boolean|Uncaught|Invalid hook/.test(message.text())) consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => { if (/https:\/\/(remori\.jp|[^/]*supabase\.)/.test(request.url())) external.push(request.url()); });
  const talkScreens = ['19','19-failed','20','21','22','24','bind-three','bind-six','bind-error','video-playback','15','16','17','17-long','17-inner','talk-live','talk-offline','talk-partial','thinking','thinking-slow','progress-0','progress-45','progress-85','progress-cross','progress-loop','progress-bound'];
  const screens = ['hello', 'email', 'code', 'home-locked', 'scan', 'book-confirm', 'remori-confirm', 'book-registered', 'other-book', 'other-remori', 'missing-book', 'missing-remori', 'invalid', 'offline', 'home-open', 'home-unavailable', '04', '05', '08', '09', '10', '11', '12', 'wait', '13', '13e', 'media-offline', 'scan-owner', ...talkScreens];
  const output = new URL('../review/1014_08/', import.meta.url);
  await mkdir(output, { recursive: true });
  const journeyOutput = new URL('../review/1017_01/mobile/', import.meta.url);
  await mkdir(journeyOutput, { recursive: true });
  const talkOutput = new URL('../review/1017_02/mobile/', import.meta.url);
  await mkdir(talkOutput, { recursive: true });
  for (const screen of screens) {
    await page.goto(`${base}/review?screen=${screen}`);
    if (talkScreens.includes(screen)) await page.getByRole('button', {name:'本棚',exact:true}).waitFor();
    else await page.getByRole('heading').first().waitFor({ timeout: 60000 });
    assert.equal(await page.getByText('Uncaught Error', { exact: true }).count(), 0, `${screen}: Expoエラー画面がない`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every((image) => image.complete));
    if (screen === 'media-offline') {
      await page.getByRole('button', { name: '写真・動画をひらく ＋', exact: true }).click();
      await page.getByRole('button', { name: 'もう一度、送る', exact: true }).waitFor();
    }
    if (screen === '11') await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, `${screen}: 横にはみ出さない`);
    if (talkScreens.includes(screen)) {
      await page.waitForTimeout(150);
      if(['15','16','17'].includes(screen))await page.evaluate(()=>{for(const element of document.querySelectorAll('*'))if(element.scrollTop)element.scrollTop=0;});
      await page.screenshot({ path: fileURLToPath(new URL(`${screen}.png`, talkOutput)) });
      if (screen.startsWith('progress-')) await page.getByRole('progressbar').screenshot({ path: fileURLToPath(new URL(`${screen}-cord.png`, talkOutput)) });
    } else await page.screenshot({ path: fileURLToPath(new URL(`${screen}.png`, ['04', '05', '08', '09', '10', '11', '12', 'wait', '13', '13e', 'media-offline', 'scan-owner'].includes(screen) ? journeyOutput : output)) });
    console.log(`390 × 844: ${screen}`);
  }
  // 入力・確認・戻る操作を実際に押す（いずれも見本で外部送信しない）。
  await page.goto(`${base}/review?screen=hello`);
  await page.getByRole('button', { name: 'ぼくと、はじめよう' }).click();
  await page.getByRole('textbox', { name: 'メールアドレス' }).fill('you@example.com');
  await page.getByRole('button', { name: '6桁の数字を送る' }).click();
  await page.getByRole('textbox', { name: '届いた6桁の数字' }).fill('123456');
  assert.equal(await page.getByRole('button', { name: 'ログインする', exact: true }).isEnabled(), true);
  await page.goto(`${base}/review?screen=book-confirm`);
  await page.getByRole('button', { name: 'この本を、自分のものに' }).click();
  await page.getByRole('heading', { name: 'この本は、 きみしか開けなくなるよ。' }).waitFor();
  await page.getByRole('button', { name: 'ホームへ' }).click();
  await page.getByRole('button', { name: 'REMORIにタッチする' }).click();
  await page.getByRole('button', { name: 'やめる' }).click();
  assert.equal(await page.getByRole('button', { name: 'REMORIにタッチする' }).isVisible(), true);
  await page.goto(`${base}/review?screen=09`);
  await page.getByRole('button', { name: 'この日で、次へ', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'この日で、次へ', exact: true }).isDisabled(), true);
  await page.getByRole('button', { name: '10月17日', exact: true }).click();
  await page.getByRole('button', { name: '1日ふやす', exact: true }).click();
  await page.getByRole('button', { name: 'この日で、次へ', exact: true }).click();
  await page.getByRole('button', { name: '友だち', exact: true }).click();
  await page.getByRole('button', { name: '次へ', exact: true }).click();
  await page.getByRole('textbox', { name: '地名で探す' }).fill('鎌倉');
  await page.getByRole('button', { name: '探す', exact: true }).click();
  await page.getByText('ピンの場所：鎌倉・由比ヶ浜', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'この場所で、次へ', exact: true }).click();
  await page.getByRole('textbox', { name: '旅の名前' }).fill('海まで、寄り道');
  await page.getByRole('button', { name: '戻る', exact: true }).click();
  assert.equal(await page.getByRole('textbox', { name: '地名で探す' }).inputValue(), '鎌倉・由比ヶ浜');
  await page.getByRole('button', { name: 'この場所で、次へ', exact: true }).click();
  await page.getByRole('button', { name: 'この旅で、はじめる', exact: true }).click();
  await page.getByRole('button', { name: '旅から、帰ってきたよ', exact: true }).waitFor();
  await page.getByRole('button', { name: '旅から、帰ってきたよ', exact: true }).click();
  await page.getByRole('button', { name: '写真・動画をひらく ＋', exact: true }).waitFor();
  await page.goto(`${base}/review?screen=13`);
  await page.getByRole('button', { name: '2番目を動かす' }).click();
  await page.getByRole('button', { name: '前へ', exact: true }).click();
  await page.getByRole('button', { name: '写真・動画をひらく ＋', exact: true }).waitFor();
  await page.screenshot({ path: fileURLToPath(new URL('13-reordered.png', journeyOutput)) });
  await page.goto(`${base}/review?screen=media-offline`);
  await page.getByRole('button', { name: '写真・動画をひらく ＋', exact: true }).click();
  await page.getByRole('button', { name: 'もう一度、送る', exact: true }).click();
  await page.getByRole('button', { name: 'もう一度、送る', exact: true }).waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '選んだ 1 つで、REMORI と話す', exact: true }).click();
  await page.getByRole('heading', { name: 'この旅のつづきは、 もう少し待っていてね。' }).waitFor();
  await page.goto(`${base}/review?screen=scan-owner`);
  await page.getByRole('button', { name: '写真・動画をひらく ＋', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'この本を、自分のものに' }).count(), 0);
  await page.goto(`${base}/review?screen=talk-live`);
  await page.getByRole('textbox', {name:'REMORIに話す'}).fill('海の時間を、覚えていたい');
  await page.getByRole('button', {name:'話す',exact:true}).click();
  assert.equal(await page.getByRole('textbox', {name:'REMORIに話す'}).inputValue(), '');
  await page.getByText('海の時間を、覚えていたい',{exact:true}).waitFor();
  await page.getByText('ゆっくり、',{exact:true}).waitFor();
  await page.getByText('ゆっくり、聞いているよ。',{exact:true}).waitFor();
  await page.goto(`${base}/review?screen=talk-offline`);
  await page.getByRole('textbox', {name:'REMORIに話す'}).fill('戻してほしい言葉');
  await page.getByRole('button', {name:'話す',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="REMORIに話す"]').value === '戻してほしい言葉');
  await page.goto(`${base}/review?screen=16`);
  await page.getByRole('button',{name:'2番目の写真'}).click();
  await page.getByText('ゆっくり、聞いているよ。',{exact:true}).waitFor();
  assert.equal((await page.locator('body').innerText()).includes('[[photo:'),false);
  await page.goto(`${base}/review?screen=17`);
  assert.equal(await page.getByRole('textbox',{name:'REMORIに話す'}).isEditable(),false);
  await page.getByRole('button',{name:'ちょっと違う',exact:true}).click();
  await page.getByRole('textbox',{name:'きみの言葉で'}).fill('一緒にいた人が、大切だった。');
  await page.screenshot({path:fileURLToPath(new URL('17-revising.png',talkOutput))});
  await page.getByRole('button',{name:'この気持ちで、伝える',exact:true}).click();
  await page.getByText('きみの答え：ちょっと違う',{exact:true}).waitFor();
  await page.getByRole('button',{name:'本棚',exact:true}).waitFor();
  await page.waitForTimeout(2200);
  await page.goto(`${base}/review?screen=17-long`);
  await page.getByTestId('insight-card').screenshot({path:fileURLToPath(new URL('17-long-card.png',talkOutput))});
  const roof=await page.locator('img[src*="ema-roof"]').boundingBox();
  const label=await page.getByRole('heading').boundingBox();
  assert.ok(roof&&label&&label.y>=roof.y+roof.height,'長い名前も屋根の下に収まる');
  for (const [scene,count] of [['bind-three',3],['bind-six',6],['bind-error',3]]) {
    await page.goto(`${base}/review?screen=${scene}`);
    await page.getByRole('button',{name:'このページに、結ぶ',exact:true}).click();
    if(scene==='bind-error') {await page.getByText('うまく結べなかったみたい。もう一度ためしてね',{exact:true}).waitFor();await page.getByRole('button',{name:'このページに、結ぶ',exact:true}).click();}
    await page.getByRole('button',{name:'結んだ旅を見る',exact:true}).click();
    await page.getByText(count===3?'結んだ、3つの旅。':'結び終わり',{exact:true}).waitFor();
  }
  await page.goto(`${base}/review?screen=19`);
  await page.getByRole('button',{name:'できたか、確かめる',exact:true}).click();
  await page.getByRole('button',{name:'このページに、結ぶ',exact:true}).waitFor();
  await page.goto(`${base}/review?screen=video-playback`);
  await page.locator('video').evaluate(async video=>{window.reviewVideo=video;await video.play();});
  await page.waitForFunction(()=>document.querySelector('video').currentTime>.2);
  await page.getByRole('button',{name:'本棚',exact:true}).click();
  assert.equal(await page.locator('video').count(),0);
  assert.equal(await page.evaluate(()=>window.reviewVideo.paused),true,'本棚へ移ると再生を止める');
  assert.deepEqual(consoleErrors, [], 'React・SVGの警告がない');
  assert.deepEqual(errors, [], '画面の実行エラーがない');
  assert.deepEqual(external, [], '見本は本番へアクセスしない');
  await writeFile(new URL('../manifest.json', talkOutput), JSON.stringify({ viewport: { width: 390, height: 844 }, renderer: 'Expo Web / Chromium', mock: 'NFC・ログイン・APIは画面見本。実機検証ではない。', screens, interactions: ['ログインの入力と6桁判定', '本の登録確認→完了', 'スキャンの取消', '旅の4段階・戻る・登録・旅行後へ', '日時なしを前へ動かす', '送信切断→同じ選択を再送→話す', '登録済みの本は確認なしで中へ', '会話の即時消去・部分受信・送信前失敗の復元', '写真を押して返事', '気持ちの言い直し・長文の屋根', '結ぶ失敗の再試行・3/6ページのお祝い', '19の再確認から20', 'ローカル動画の再生と本棚移動時の停止'], errors, externalRequests: external }, null, 2) + '\n');
} catch(error) {
  await browser?.contexts()[0]?.pages().at(-1)?.screenshot({path:join(tmpdir(),'1017_02-review-failure.png')});
  throw error;
} finally {
  await browser?.close();
  if (server.pid) { try { if (process.platform === 'win32') server.kill(); else process.kill(-server.pid, 'SIGTERM'); } catch {} }
}
