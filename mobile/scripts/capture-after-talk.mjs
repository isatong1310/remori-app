import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdir,writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const base='http://localhost:8099';
const out=new URL(process.env.REVIEW_OUTPUT || '../review/1025_03/',import.meta.url);
await mkdir(out,{recursive:true});
const server=spawn(process.execPath,[fileURLToPath(new URL('../node_modules/expo/bin/cli',import.meta.url)),'start','--web','--port','8099','--max-workers','2'],{env:{...process.env,EXPO_OFFLINE:'1',EXPO_NO_DOTENV:'1',EXPO_PUBLIC_SUPABASE_URL:'',EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'',CI:'1'},stdio:'pipe'});
server.stdout.on('data',()=>{});server.stderr.on('data',d=>process.stderr.write(d));
let browser;
const deadline=setTimeout(()=>{server.kill();process.exit(1);},240000);
try {
  for(let i=0;i<180;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
  const page=await browser.newPage({viewport:{width:390,height:844},locale:'ja-JP',reducedMotion:'reduce'});
  const errors=[],external=[],shots=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{const url=route.request().url();if(/^https?:/.test(url)&&!url.startsWith(base)){external.push(url);return route.abort();}return route.continue();});
  async function shot(name){await page.screenshot({path:fileURLToPath(new URL(`${name}.png`,out)),fullPage:true});shots.push(name);}
  async function open(screen){await page.goto(`${base}/review?screen=${screen}`,{waitUntil:"domcontentloaded",timeout:120000});await page.getByRole('button').first().waitFor({timeout:60000});await page.evaluate(()=>document.fonts.ready);}
  await open('after-talk');
  await page.getByTestId('trip-page').waitFor();await shot('waiting');await page.getByTestId('trip-page').scrollIntoViewIfNeeded();await shot('waiting-summary');
  await page.getByText('できたか、いまは確かめられないよ。もう一度ためしてね。').waitFor({timeout:15000});await page.getByText('できたか、いまは確かめられないよ。もう一度ためしてね。').scrollIntoViewIfNeeded();await shot('waiting-offline');
  // 操作せず、次の自動確認だけで完成画面に進む。
  await page.getByRole('button',{name:'このページに、結ぶ',exact:true}).waitFor({timeout:15000});await shot('ready');
  await page.getByRole('button',{name:'このページに、結ぶ',exact:true}).click();
  await page.getByText('うまく結べなかったみたい。もう一度ためしてね',{exact:true}).waitFor();await page.getByText('うまく結べなかったみたい。もう一度ためしてね',{exact:true}).scrollIntoViewIfNeeded();await shot('bind-error');
  await page.getByRole('button',{name:'このページに、結ぶ',exact:true}).click();
  await page.getByRole('button',{name:'結んだ旅を見る',exact:true}).waitFor();await shot('bound');
  await page.getByRole('button',{name:'結んだ旅を見る',exact:true}).click();
  await page.getByRole('button',{name:'鎌倉・由比ヶ浜の旅と、また出会う',exact:true}).click();
  const answer=page.getByRole('textbox',{name:'いまの気持ち',exact:true});
  await answer.fill('また同じみんなと歩きたい。');
  await page.getByRole('button',{name:'今の気持ちを、話す',exact:true}).click();
  await page.getByText('うまく受け取れなかったよ。もう一度ためしてね',{exact:true}).waitFor();
  assert.equal(await answer.inputValue(),'また同じみんなと歩きたい。');await answer.scrollIntoViewIfNeeded();await shot('revisit-error');
  await page.getByRole('button',{name:'今の気持ちを、話す',exact:true}).click();
  await page.getByText(/次の旅を話すとき、この答えも思い出すね/).waitFor();await shot('revisit-done');
  await open('19-failed');await page.getByText(/動画づくりが/).waitFor();await shot('render-failed');
  assert.equal(await page.getByText('動画をつくっているよ',{exact:true}).count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  await writeFile(new URL('manifest.json',out),JSON.stringify({viewport:'390x844',mock:'after-talk: queued → 通信失敗 → done → bind失敗/成功 → revisit失敗/成功',shots,errors,external},null,2)+'\n');
  console.log('待機から再訪までの固定データによる画面確認が完了');
}finally{clearTimeout(deadline);await browser?.close();server.kill();}
