import {chromium} from '@playwright/test';
import {spawn,execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const output=new URL('../review/1017_03/mobile/',import.meta.url),base='http://localhost:8087';
const server=spawn(process.execPath,[fileURLToPath(new URL('../node_modules/expo/bin/cli',import.meta.url)),'start','--web','--port','8087'],{cwd:new URL('../',import.meta.url),env:{...process.env,EXPO_OFFLINE:'1',EXPO_NO_DOTENV:'1',EXPO_PUBLIC_SUPABASE_URL:'',EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'',CI:'1'},stdio:'pipe',detached:process.platform!=='win32',windowsHide:true});
let log='',browser;server.stdout.on('data',d=>log+=d);server.stderr.on('data',d=>log+=d);
try{
  let ready=false;for(let i=0;i<120;i++){try{ready=(await fetch(base)).ok;}catch{}if(ready)break;await new Promise(r=>setTimeout(r,500));}assert.ok(ready,log.slice(-2000));
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,locale:'ja-JP',reducedMotion:'reduce'});
  page.setDefaultTimeout(15000);
  const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{const url=new URL(route.request().url());if(['http:','https:'].includes(url.protocol)&&url.origin!==base){external.push(url.origin);return route.abort();}return route.continue();});
  await mkdir(output,{recursive:true});
  async function open(scene){await page.goto(`${base}/review?screen=${scene}`);if(scene==='23-fullscreen')await page.getByRole('button',{name:'全画面で見る',exact:true}).waitFor();else await page.getByRole('heading').first().waitFor();await page.evaluate(()=>document.fonts.ready);await page.waitForFunction(()=>[...document.images].every(i=>i.complete));}
  const screens=['23','23-quote','23-failed','23-video','account-home','account-menu','account-delete','account-failed','account-cleanup','account-done'];
  for(const scene of screens){await open(scene);await page.screenshot({path:fileURLToPath(new URL(`${scene}.png`,output))});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);}
  await open('23');
  const send=page.getByRole('button',{name:'今の気持ちを、話す',exact:true});assert.equal(await send.isDisabled(),true);
  await page.getByRole('button',{name:'話したことを、読み返す',exact:true}).click();
  await page.getByText('きみの答え：合ってる',{exact:true}).waitFor();
  assert.equal(await page.locator('body').innerText().then(t=>/\[\[(photo|pick)/.test(t)),false);
  await page.screenshot({path:fileURLToPath(new URL('23-talklog.png',output))});
  await page.getByRole('button',{name:'話したことを、閉じる',exact:true}).click();
  await page.getByRole('textbox',{name:'いまの気持ち'}).fill('今も、寄り道したい。');await send.click();
  await page.getByText('聞かせてくれて、ありがとう。',{exact:false}).waitFor();
  assert.equal(await page.getByRole('textbox',{name:'いまの気持ち'}).count(),0);
  await page.screenshot({path:fileURLToPath(new URL('23-done.png',output))});
  await open('23-failed');await page.getByRole('textbox',{name:'いまの気持ち'}).fill('今も大切。');
  await page.getByRole('button',{name:'今の気持ちを、話す',exact:true}).click();
  await page.getByText('うまく受け取れなかったよ。もう一度ためしてね',{exact:true}).waitFor();
  assert.equal(await page.getByRole('textbox',{name:'いまの気持ち'}).inputValue(),'今も大切。');
  await page.screenshot({path:fileURLToPath(new URL('23-error.png',output))});
  await page.getByRole('button',{name:'今の気持ちを、話す',exact:true}).click();await page.getByText('聞かせてくれて、ありがとう。',{exact:false}).waitFor();
  await open('23-video');await page.locator('video').evaluate(async v=>{window.testVideo=v;await v.play();});await page.waitForFunction(()=>document.querySelector('video').currentTime>.1);
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
  await page.waitForURL(base+'/');assert.equal(await page.locator('video').count(),0);assert.equal(await page.evaluate(()=>window.testVideo.paused),true);
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});document.dispatchEvent(new Event('visibilitychange'));});
  assert.equal(await page.locator('video').count(),0);
  await open('23-fullscreen');
  await page.getByRole('button',{name:'全画面で見る',exact:true}).click();
  await page.getByRole('button',{name:'全画面を閉じる',exact:true}).waitFor();
  assert.equal(await page.locator('video').count(),1);
  await page.screenshot({path:fileURLToPath(new URL('23-fullscreen.png',output))});
  await page.getByRole('button',{name:'全画面を閉じる',exact:true}).click();
  await page.getByRole('button',{name:'全画面で見る',exact:true}).waitFor();
  assert.equal(await page.locator('video').count(),1);
  await page.getByRole('button',{name:'全画面で見る',exact:true}).click();
  await page.locator('video').evaluate(async v=>{window.testVideo=v;await v.play();});
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
  await page.waitForURL(base+'/');assert.equal(await page.locator('video').count(),0);assert.equal(await page.evaluate(()=>window.testVideo.paused),true);
  await open('23-collecting');
  await page.getByText('この旅から、',{exact:false}).waitFor();
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
  assert.ok(page.url().includes('23-collecting'));
  await page.getByText('この旅から、',{exact:false}).waitFor();
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});document.dispatchEvent(new Event('visibilitychange'));});
  await page.screenshot({path:fileURLToPath(new URL('23-collecting.png',output))});
  await open('account-home');await page.getByRole('button',{name:'アカウント',exact:true}).click();
  await page.getByRole('button',{name:'ログアウト',exact:true}).click();await page.getByRole('button',{name:'ぼくと、はじめよう',exact:true}).waitFor();
  for(const scene of ['account-delete','account-failed','account-cleanup']){
    await open(scene);const remove=page.getByRole('button',{name:'アカウントを消す',exact:true});
    assert.equal(await remove.isDisabled(),true);
    await page.getByRole('checkbox').click();assert.equal(await remove.isEnabled(),true);
    if(scene==='account-delete')await page.screenshot({path:fileURLToPath(new URL('account-checked.png',output))});
    await remove.click();
    if(scene==='account-failed') {await page.getByText('途中で止まってしまったよ。少ししてから、もう一度ためしてね',{exact:true}).waitFor();assert.equal(await page.getByRole('heading',{name:'消したよ。',exact:true}).count(),0);await page.screenshot({path:fileURLToPath(new URL('account-error.png',output))});await remove.click();}
    if(scene==='account-cleanup'){await page.getByRole('button',{name:'この端末のログインを消す',exact:true}).click();}
    await page.getByRole('heading',{name:'消したよ。',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'本棚',exact:true}).count(),0);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  await writeFile(new URL('../manifest.json',output),JSON.stringify({screens:[...screens,'23-fullscreen','23-collecting'],viewport:{width:390,height:844},interactions:['空欄で送信不可','話したことの開閉・制御トークンなし','振り返り成功・失敗と再試行','動画再生・背景化で閉じる・復帰しても開かない','全画面の開閉・映像は1つ・全画面から背景化でも閉じる','写真選択中の背景通知では選択画面を維持','アカウント入口とログアウト','削除の確認しるし・失敗と再試行・成功画面','端末の片付けだけの再試行'],errors,externalRequests:external},null,2)+'\n');
} catch(error){await browser?.contexts()[0]?.pages().at(-1)?.screenshot({path:join(tmpdir(),'1017_03-review-failure.png')});throw error;}
finally{await browser?.close();try{if(process.platform==='win32')execFileSync('taskkill',['/pid',String(server.pid),'/T','/F'],{stdio:'ignore',windowsHide:true});else process.kill(-server.pid,'SIGTERM');}catch{}await writeFile(join(tmpdir(),'1017_03-expo.log'),log);}
