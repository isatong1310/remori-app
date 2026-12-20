import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const base = process.env.KIZUKI_REVIEW_BASE || 'http://localhost:8093';
const out = new URL('../review/1022_03/', import.meta.url);
// 開発サーバーは非表示の子プロセス。撮影の成功・失敗のどちらでも終了する。
const server = process.env.KIZUKI_REVIEW_BASE ? null : spawn(process.execPath, [fileURLToPath(new URL('../node_modules/expo/bin/cli', import.meta.url)), 'start', '--web', '--port', '8093'], { windowsHide: true, stdio: 'pipe', env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', CI: '1' } });
server?.stdout.on('data', () => {});
server?.stderr.on('data', d => process.stderr.write(d));
let browser;
const screenshots = [], errors = [], external = [];
try {
  for (let i=0; i<120; i++) {
    try { if ((await fetch(base)).ok) break; } catch {}
    if (server && server.exitCode !== null) throw Error('Expoが終了しました');
    await new Promise(r => setTimeout(r, 500));
  }
  browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width:390, height:844 }, deviceScaleFactor:1, locale:'ja-JP', reducedMotion:'reduce' });
  page.setDefaultTimeout(30000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(base)) external.push(r.url()); });
  await mkdir(out, { recursive:true });
  const shot = async name => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every(i => i.complete));
    await page.screenshot({ path:fileURLToPath(new URL(`${name}.png`, out)) }); screenshots.push(name);
  };
  const open = async (mode, scale=1) => {
    await page.goto(`${base}/review?screen=kizuki-${mode}&textScale=${scale}`);
    await page.getByText(mode.startsWith('home-') ? 'おかえり。' : 'ぼくと話す', {exact:true}).waitFor();
    await page.evaluate(() => document.fonts.ready);
    if (scale > 1) await page.evaluate(scale => {
      // WebではOSの文字倍率が反映されないため、既存の確認スクリプトと同じ方法で模擬する。
      const rows = [...document.querySelectorAll('[class*="css-text"],input,textarea')].map(el => ({el,style:getComputedStyle(el)})).map(({el,style})=>({el,font:parseFloat(style.fontSize),line:parseFloat(style.lineHeight)}));
      rows.forEach(({el,font,line})=>{el.style.fontSize=`${font*scale}px`;if(Number.isFinite(line))el.style.lineHeight=`${line*scale}px`;});
    }, scale);
  };
  const click = label => page.getByRole('button',{name:label,exact:true}).click();
  for (const [width,height] of [[390,844],[375,667]]) {
    await page.setViewportSize({width,height});
    await open('home-ready'); await page.getByRole('button',{name:'話す',exact:true}).scrollIntoViewIfNeeded(); await shot(`home-ready-${width}`);
    await click('話す'); await page.getByRole('button',{name:'いいよ',exact:true}).waitFor(); await shot(`invite-${width}`);
    await click('いいよ'); await page.getByRole('textbox',{name:'話す',exact:true}).waitFor();
    await page.getByRole('textbox',{name:'話す',exact:true}).fill('物を大事にする人なんじゃない？');
    await page.getByRole('button',{name:'話す',exact:true}).waitFor({state:'visible'});
    await shot(`conversation-${width}`);
    await click('話す'); await page.getByText('大事にする人かあ。じゃあ、そのスニーカーで、足が痛くなるとしたら？',{exact:true}).waitFor();
    await open('home-waiting'); await page.getByText('次に話せるのは10月30日',{exact:true}).waitFor(); assert.equal(await page.getByRole('button',{name:'話す',exact:true}).count(),0); await shot(`home-waiting-${width}`);
    await open('home-ready'); await click('ぼくが覚えていることをひらく'); await page.getByText('持っていった問い',{exact:true}).waitFor(); await shot(`questions-${width}`);
    await page.getByText('変わってきたこと（かも）',{exact:true}).scrollIntoViewIfNeeded(); await shot(`changes-${width}`);
    await open('offer'); await page.getByRole('button',{name:'この問いを持っていく',exact:true}).waitFor(); await shot(`offer-${width}`);
    await click('自分の言葉にする');
    const own = page.getByRole('textbox',{name:'自分の言葉にする',exact:true});
    await own.fill('あいう'); assert.equal(await page.getByRole('button',{name:'この問いを持っていく',exact:true}).isDisabled(),true);
    await own.fill('あ'.repeat(81)); assert.equal(await page.getByRole('button',{name:'この問いを持っていく',exact:true}).isDisabled(),true);
    await own.fill('次の旅で、これからの時間を大事にしたい？'); await shot(`rewrite-${width}`);
    await click('この問いを持っていく'); await page.getByText('きみの言葉で持っていこう。次の旅のとき、また聞くね。',{exact:true}).waitFor(); await shot(`ending-${width}`);
    await click('ホームに戻る'); await page.getByText('次に話せるのは10月30日',{exact:true}).waitFor();
    await open('error'); await page.getByRole('textbox',{name:'話す',exact:true}).fill('思い出があるなら持っておくかも'); await click('話す');
    await page.getByRole('alert').waitFor(); assert.equal(await page.getByRole('button',{name:'話す',exact:true}).isDisabled(),true); await shot(`error-${width}`);
    await click('もう一度、確かめる'); await page.getByRole('textbox',{name:'話す',exact:true}).waitFor(); assert.equal(await page.getByRole('textbox',{name:'話す',exact:true}).inputValue(),'思い出があるなら持っておくかも');
  }
  await page.setViewportSize({width:390,height:844});
  await open('home-active'); await page.getByRole('button',{name:'続きを話す',exact:true}).waitFor(); await shot('home-active');
  await open('home-none'); assert.equal(await page.getByText('ぼくと話す',{exact:true}).count(),0); assert.equal(await page.getByText(/次に話せるのは/).count(),0);
  await open('invite'); await click('また今度'); await page.getByText('わかった。また今度ね。',{exact:true}).waitFor(); await shot('declined');
  for (const choice of ['この問いを持っていく','今回はいい']) { await open('offer'); await click(choice); await page.getByRole('button',{name:'ホームに戻る',exact:true}).waitFor(); }
  await open('thinking'); await page.getByRole('textbox',{name:'話す',exact:true}).fill('思い出があるなら持っておくかも'); await click('話す'); await page.getByText(/きみの話を、たどってるよ/).waitFor(); await shot('thinking');
  await page.getByText(/もう少し、考えてるよ/).waitFor(); await shot('thinking-slow');
  await page.setViewportSize({width:375,height:667}); await open('offer',2); await page.getByRole('button',{name:'今回はいい',exact:true}).scrollIntoViewIfNeeded(); await shot('offer-large-text');
  await open('home-ready',2); await page.getByRole('button',{name:'話す',exact:true}).scrollIntoViewIfNeeded(); await shot('home-large-text');
  // 入力欄を共有する既存の旅の会話も描画する。
  await page.goto(`${base}/review?screen=15`); await page.getByRole('textbox',{name:'REMORIに話す',exact:true}).waitFor(); await shot('journey-regression');
  assert.deepEqual(errors,[]); assert.deepEqual(external,[]);
  await writeFile(new URL('validation.json',out), JSON.stringify({screenshots,errors,external,fixture:true,viewports:[[390,844],[375,667]],textScaleMethod:'ReviewTextScale + Web Text/Input倍率（OS実測ではない）',checks:['readyから開始','activeの入口','waitingの日本時間の日付','none非表示','問い・変化','accept/messageの逐次表示','decline','carry keep/rewrite/skip','4〜80字','error後のGETと入力復元','待ち表示15秒','文字2倍','既存の旅の会話']},null,2)+'\n');
  console.log(`画面確認完了: ${screenshots.length}枚`);
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    if (process.platform === 'win32') { const killer=spawn('taskkill',['/pid',String(server.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'}); await new Promise(r=>killer.once('exit',r)); }
    else server.kill('SIGTERM');
  }
}
