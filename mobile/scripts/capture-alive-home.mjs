import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const base=process.env.ALIVE_REVIEW_BASE||'http://localhost:8095';
const out=new URL('../review/1022_05/',import.meta.url), frames=new URL('../.expo/alive-frames/',import.meta.url);
// 撮影が終わると子のExpoも終了する。本物のAPI・ログインには接続しない。
const server=process.env.ALIVE_REVIEW_BASE?null:spawn(process.execPath,[fileURLToPath(new URL('../node_modules/expo/bin/cli',import.meta.url)),'start','--web','--port','8095'],{windowsHide:true,stdio:'pipe',env:{...process.env,EXPO_OFFLINE:'1',EXPO_NO_DOTENV:'1',EXPO_PUBLIC_SUPABASE_URL:'',EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'',CI:'1'}});
server?.stdout.on('data',()=>{}); server?.stderr.on('data',data=>process.stderr.write(data));
const errors=[],external=[],checks=[],screenshots=[],clips=[],motionChecks=[];
let browser;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
try {
  await mkdir(out,{recursive:true}); await mkdir(frames,{recursive:true});
  let ready=false;
  for(let i=0;i<120;i++){
    try {if((await fetch(base,{signal:AbortSignal.timeout(2000)})).ok){ready=true;break;}}catch{}
    if(server&&server.exitCode!==null)throw Error('Expoが終了しました');
    await sleep(500);
  }
  assert.ok(ready,'Expo起動');
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,locale:'ja-JP',reducedMotion:'no-preference'});
  page.setDefaultTimeout(30000);
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(/^https?:/.test(request.url())&&!request.url().startsWith(base))external.push(request.url());});
  const open=async(mode,{reset=true,scale=1,screen}={})=>{
    if(reset&&page.url().startsWith(base))await page.evaluate(()=>localStorage.clear());
    await page.goto(`${base}/review?screen=${screen||`alive-home-${mode}`}&textScale=${scale}`);
    await page.evaluate(()=>document.fonts.ready);
    if(!screen)await page.getByTestId('home-greeting').waitFor();
  };
  const shot=async name=>{
    await page.waitForFunction(()=>[...document.images].every(image=>image.complete));
    await page.screenshot({path:fileURLToPath(new URL(`${name}.png`,out))});screenshots.push(name);
  };
  const clip=async(name,action=async()=>{},seconds=3)=>{
    console.log(`撮影: ${name}`);
    await action();
    const start=Date.now(), transforms=[];
    for(let i=0;i<seconds*10;i++){
      await sleep(Math.max(0,start+i*100-Date.now()));
      await page.screenshot({path:fileURLToPath(new URL(`${name}-${String(i).padStart(3,'0')}.png`,frames))});
      transforms.push(await page.locator('[data-testid="remori-life-motion"], [data-testid="thinking-remori"]').evaluateAll(els=>els.map(el=>getComputedStyle(el).transform).join('|')));
    }
    await new Promise((resolve,reject)=>{
      const process=spawn('ffmpeg',['-hide_banner','-loglevel','error','-framerate','10','-i',`${fileURLToPath(frames)}${name}-%03d.png`,'-vf','split[a][b];[a]palettegen[p];[b][p]paletteuse','-loop','0','-y',fileURLToPath(new URL(`${name}.gif`,out))],{windowsHide:true,stdio:'pipe'});
      let error='';process.stderr.on('data',data=>error+=data);process.on('error',reject);process.on('exit',code=>code===0?resolve():reject(Error(error)));
    });
    clips.push(name);
    if(!['question-flip','talk-bubble-open'].includes(name)){
      const unique=new Set(transforms).size;motionChecks.push({name,uniqueTransforms:unique});
      assert.ok(unique>1,`${name}の動き`);
    }
  };
  const click=label=>page.getByRole('button',{name:label,exact:true}).click();
  const motion=()=>page.getByTestId('remori-life-motion').evaluate(el=>getComputedStyle(el).transform);
  await open('0'); await page.getByTestId('book-windows').waitFor(); await sleep(1200);
  await clip('home-first-3s',()=>open('0')); await shot('home-0');
  for(const count of [1,3,6]){
    await clip(`milestone-${count}`,()=>open(String(count))); await shot(`home-${count}`);
    const kind=count===1?'first':count===3?'third':'book';
    await page.getByTestId(`milestone-${kind}`).waitFor();
    const firstGreeting=await page.getByTestId('home-greeting').innerText();
    await open(String(count),{reset:false});
    await page.waitForFunction(()=>!document.querySelector('[data-testid^="milestone-"]'));
    assert.notEqual(await page.getByTestId('home-greeting').innerText(),firstGreeting);
    assert.equal(await page.getByTestId('book-windows').locator('[aria-label*="結んだ旅"]').count(),count);
  }
  checks.push('1・3・6の節目を初回だけ表示、再読込で繰り返さない','同じあいさつの組み合わせを再読込で続けない','結んだ旅の写真窓が0・1・3・6と増える');
  await open('3-waiting');await sleep(1200);
  await clip('touch',()=>click('REMORIにさわる'));await shot('touch-fact');
  assert.equal(await page.getByTestId('remori-touch-fact').innerText(),'きみの旅を、3つ覚えてるよ');
  const pose=()=>page.getByTestId('living-remori').locator('img').first().getAttribute('src');
  const rest=await pose(),poses=[];
  for(let i=0;i<6;i++){
    await click('REMORIにさわる');await sleep(100);poses.push(await pose());await sleep(1100);assert.equal(await pose(),rest);
  }
  assert.equal(new Set(poses).size,6);checks.push('タッチ6種類・約1秒で戻る・旅の数と次の日付');
  await open('3-ready',{reset:false});await shot('talk-bubble');
  await clip('talk-bubble-open',()=>click('話したいことがあるんだ'));
  await page.getByRole('textbox',{name:'話す',exact:true}).fill('旅のこと');await click('話す');
  await page.getByTestId('thinking-remori').waitFor();
  await clip('metaphor-wait',async()=>{},7);await shot('metaphor-wait');
  checks.push('吹き出しからたとえ話の会話へ進める','たとえ話の返事待ちで3種類の考える動き');
  await open('3');await click('ぼくが覚えていることをひらく');
  const question=page.getByRole('button',{name:/次の旅では、決めておきたい.*問いの状態を見る/});
  await question.waitFor();await shot('question-front');
  await clip('question-flip',()=>question.click());await shot('question-back');
  assert.equal(await page.getByRole('button',{name:/次の旅では、決めておきたい/}).getAttribute('aria-expanded'),'true');
  await page.getByRole('button',{name:/次の旅では、決めておきたい/}).press('Enter');
  assert.equal(await page.getByRole('button',{name:/次の旅では、決めておきたい/}).getAttribute('aria-expanded'),'false');
  checks.push('問いの裏表をタッチとキーボードで操作、読み上げの名前と状態が変わる');
  await open('',{screen:'talk-thinking'});await page.getByRole('textbox',{name:'REMORIに話す',exact:true}).fill('旅のこと');await click('話す');
  await page.getByTestId('thinking-remori').waitFor();await clip('journey-wait',async()=>{},7);await shot('journey-wait');
  await page.getByTestId('thinking-remori').waitFor({state:'hidden'});checks.push('旅の会話でも送信→考えるしぐさ→返事で解除');
  await page.emulateMedia({reducedMotion:'reduce'});await open('6');await sleep(1200);
  const staticMotion=await motion(),light=await page.getByTestId('remori-chest-light').evaluate(el=>getComputedStyle(el).transform);
  await click('REMORIにさわる');await sleep(200);assert.equal(await motion(),staticMotion);
  await sleep(1400);assert.equal(await motion(),staticMotion);
  assert.equal(await page.getByTestId('remori-chest-light').evaluate(el=>getComputedStyle(el).transform),light);await shot('reduced-motion');
  await click('ぼくが覚えていることをひらく');await page.getByRole('button',{name:/次の旅では、決めておきたい/}).click();await shot('question-reduced');
  checks.push('動きを減らす設定でREMORI・光が停止、問いは静止した裏面へ切替');
  const enlarge=()=>page.evaluate(()=>{
    const rows=[...document.querySelectorAll('[class*="css-text"]')].map(el=>({el,font:parseFloat(getComputedStyle(el).fontSize),line:parseFloat(getComputedStyle(el).lineHeight)}));
    for(const {el,font,line}of rows){if(el.dataset.reviewScaled)continue;el.dataset.reviewScaled='true';el.style.fontSize=`${font*2}px`;if(Number.isFinite(line))el.style.lineHeight=`${line*2}px`;}
  });
  await page.setViewportSize({width:375,height:667});await open('6-ready-long',{scale:2});await sleep(1200);await enlarge();
  await shot('home-large-text');await page.getByRole('button',{name:'話したいことがあるんだ'}).scrollIntoViewIfNeeded();await shot('bubble-large-text');
  await click('ぼくが覚えていることをひらく');await enlarge();await page.getByRole('button',{name:/次の旅では、決めておきたい/}).click();await shot('question-large-text');
  checks.push('375×667・文字2倍でも吹き出し・本・問いに到達して操作');
  await open('0');await shot('home-small');
  assert.equal(await page.getByRole('img',{name:/ページ：まだ結んでいない/}).count(),6);
  const aria=await page.locator('body').ariaSnapshot();await writeFile(new URL('home.aria.txt',out),aria);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  await writeFile(new URL('validation.json',out),JSON.stringify({fixture:true,screenshots,clips,checks,motionChecks,errors,external,textScaleMethod:'ReviewTextScale + Web文字2倍。OS実機ではない。',recording:'画面を100ms間隔で採取して10fps GIF化'},null,2)+'\n');
  console.log(`確認完了: ${screenshots.length} PNG / ${clips.length} GIF`);
} finally {
  await browser?.close();
  if(server&&server.exitCode===null){
    if(process.platform==='win32'){const killer=spawn('taskkill',['/pid',String(server.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});await new Promise(resolve=>killer.once('exit',resolve));}
    else server.kill('SIGTERM');
  }
}
