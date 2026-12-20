import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const base='http://localhost:8096', out=new URL('../review/1026_02/screens/',import.meta.url);
await mkdir(out,{recursive:true});
const server=spawn(process.execPath,[fileURLToPath(new URL('../node_modules/expo/bin/cli',import.meta.url)),'start','--web','--port','8096','--max-workers','2'],{env:{...process.env,EXPO_OFFLINE:'1',EXPO_NO_DOTENV:'1',EXPO_PUBLIC_SUPABASE_URL:'',EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'',CI:'1'},stdio:'pipe'});
server.stdout.on('data',()=>{});server.stderr.on('data',d=>process.stderr.write(d));
const deadline=setTimeout(()=>{server.kill();process.exit(1);},300000);
let browser;
const errors=[],external=[],checks=[],shots=[];
try{
  for(let i=0;i<180;i++){try{if((await fetch(base,{signal:AbortSignal.timeout(2000)})).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--autoplay-policy=no-user-gesture-required']});
  const page=await browser.newPage({viewport:{width:390,height:844},locale:'ja-JP',reducedMotion:'no-preference'});
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{const url=route.request().url();if(/^https?:/.test(url)&&!url.startsWith(base)){external.push(url);return route.abort();}return route.continue();});
  await page.addInitScript(()=>{
    if(!sessionStorage.getItem('sound-seeded')){localStorage.removeItem('remori.sound-and-haptics');sessionStorage.setItem('sound-seeded','1');}
    globalThis.soundCalls=[];
    const play=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(){if(this instanceof HTMLAudioElement)globalThis.soundCalls.push({source:this.src,durationMs:Math.round(this.duration*1000)});return play.call(this);};
  });
  const sound=()=>page.getByRole('switch',{name:'音',exact:true}),haptics=()=>page.getByRole('switch',{name:'振動',exact:true});
  async function open(screen,scale=1){
    await page.goto(`${base}/review?screen=${screen}&textScale=${scale}`,{timeout:120000});
    await page.locator('[role=button],[role=tab]').first().waitFor({timeout:60000});
    await page.getByTestId('startup-screen').waitFor({state:'hidden',timeout:60000});
    await page.evaluate(()=>document.fonts.ready);
    if(scale!==1)await page.evaluate(scale=>{for(const el of document.querySelectorAll('[class*="css-text"]')){const style=getComputedStyle(el),font=parseFloat(style.fontSize),line=parseFloat(style.lineHeight);el.style.fontSize=`${font*scale}px`;if(Number.isFinite(line))el.style.lineHeight=`${line*scale}px`;}},scale);
    await page.waitForTimeout(800);
  }
  async function shot(name){await page.screenshot({path:fileURLToPath(new URL(`${name}.png`,out))});shots.push(name);}
  async function calls(){return page.evaluate(()=>globalThis.soundCalls);}
  async function saved(){await page.waitForFunction(()=>{const value=localStorage.getItem('remori.sound-and-haptics');return value?.startsWith('{');});}
  await open('ux-me');assert.equal(await sound().getAttribute('aria-checked'),'true');assert.equal(await haptics().getAttribute('aria-checked'),'true');
  await page.getByTestId('feedback-controls').scrollIntoViewIfNeeded();await shot('me-both-on');
  await sound().click();await saved();await page.reload();await sound().waitFor();await page.waitForTimeout(300);
  assert.equal(await sound().getAttribute('aria-checked'),'false');assert.equal(await haptics().getAttribute('aria-checked'),'true');
  await page.getByTestId('feedback-controls').scrollIntoViewIfNeeded();await shot('sound-off-haptics-on');
  await haptics().click();await saved();await open('account-menu');
  assert.equal(await sound().getAttribute('aria-checked'),'false');assert.equal(await haptics().getAttribute('aria-checked'),'false');
  await page.getByTestId('feedback-controls').scrollIntoViewIfNeeded();await shot('account-both-off');
  await sound().click();await haptics().click();await saved();checks.push('音と振動を別々に切り替え、再読込とアカウント画面へ引き継ぐ');
  await open('ux-now');assert.deepEqual(await calls(),[]);
  const actor=page.getByRole('button',{name:'REMORIにさわる',exact:true});await actor.click();await page.waitForTimeout(150);
  assert.equal((await calls()).filter(call=>call.durationMs===180).length,1);
  await actor.click();await actor.click();assert.equal((await calls()).length,1);checks.push('起動・画面表示は無音、REMORIへの接触だけ木の音、連打は1回');
  await open('ux-me');await sound().click();await saved();await open('ux-now');await actor.click();await page.waitForTimeout(150);assert.deepEqual(await calls(),[]);checks.push('音オフでREMORIに触れても鳴らない');
  await open('account-menu');await sound().click();await saved();
  await open('ux-index-full');assert.deepEqual(await calls(),[]);await page.getByTestId('book-windows').getByRole('button',{name:/^6ページ/}).click();await page.waitForTimeout(150);
  assert.equal((await calls()).filter(call=>call.durationMs===220).length,1);checks.push('目次を選んだ時だけ紙の音');
  await open('20');await page.getByRole('button',{name:'このページに、結ぶ',exact:true}).click();
  await page.getByRole('button',{name:'結んだ旅を見る',exact:true}).waitFor();await page.waitForTimeout(150);
  assert.equal((await calls()).filter(call=>call.durationMs===680).length,1);await shot('bound');checks.push('結ぶ操作が成功して結び終えた瞬間に専用音を1回');
  await open('video-playback');const video=page.locator('video');await video.evaluate(v=>v.play());
  await page.getByRole('button',{name:'REMORIにさわる',exact:true}).click();await page.waitForTimeout(150);assert.deepEqual(await calls(),[]);
  await video.evaluate(v=>v.pause());await page.waitForTimeout(850);
  await page.getByRole('button',{name:'REMORIにさわる',exact:true}).click();await page.waitForTimeout(150);
  assert.equal((await calls()).filter(call=>call.durationMs===180).length,1);checks.push('実際のWeb動画の再生中はSEを抑制し、停止後に復帰');
  await page.emulateMedia({reducedMotion:'reduce'});await open('ux-now');await actor.click();await page.waitForTimeout(150);assert.deepEqual(await calls(),[]);checks.push('動きを減らす設定ではSEなし');
  await page.setViewportSize({width:320,height:667});await open('ux-me',3.2);await haptics().scrollIntoViewIfNeeded();await shot('settings-large-320');
  for(const control of [sound(),haptics()]){const box=await control.boundingBox();assert(box.width<=320&&box.height>=44);}
  checks.push('320px・文字3.2倍でも2つの設定を操作できる');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  await writeFile(new URL('validation.json',out),JSON.stringify({renderer:'Expo Web / Chromium',nativeDevice:false,shots,checks,errors,external},null,2)+'\n');
  console.log(`効果音の操作確認: ${checks.length}項目、${shots.length}枚`);
}finally{clearTimeout(deadline);await browser?.close();server.kill();}
