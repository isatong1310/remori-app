// 外部認証・メール送信なしで、アプリとWebのログイン画面と操作を確かめる。
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdir,writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const mobile='http://localhost:8097',web='http://localhost:3009',out=new URL('../review/1026_03/screens/',import.meta.url);
await mkdir(out,{recursive:true});
const expo=spawn(process.execPath,[fileURLToPath(new URL('../node_modules/expo/bin/cli',import.meta.url)),'start','--web','--port','8097','--max-workers','2'],{cwd:new URL('../',import.meta.url),env:{...process.env,EXPO_OFFLINE:'1',EXPO_NO_DOTENV:'1',EXPO_PUBLIC_SUPABASE_URL:'',EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'',CI:'1'},stdio:'pipe'});
const next=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','3009'],{cwd:new URL('../../',import.meta.url),env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',SUPABASE_URL:'http://127.0.0.1:1',SUPABASE_SERVICE_ROLE_KEY:'review-only',SUPABASE_PUBLISHABLE_KEY:'review-only',ANTHROPIC_API_KEY:'review-only'},stdio:'pipe'});
for(const server of [expo,next]){server.stdout.on('data',()=>{});server.stderr.on('data',()=>{});}
const deadline=setTimeout(()=>{expo.kill();next.kill();process.exit(1);},300000);
let browser;const errors=[],external=[],shots=[],checks=[];
try{
  await Promise.all([mobile,web+'/dev/preview?s=02'].map(async url=>{for(let i=0;i<180;i++){try{if((await fetch(url,{signal:AbortSignal.timeout(2000)})).ok)return;}catch{}await new Promise(r=>setTimeout(r,500));}throw new Error('起動できませんでした');}));
  browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:390,height:844},locale:'ja-JP',reducedMotion:'reduce'});
  page.on('pageerror',error=>errors.push(error.message));
  let status={stage:'signedOut'},reply={stage:'complete'},failure=false;const posts=[];
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===web&&url.pathname.startsWith('/api/auth/')){
      if(url.pathname.endsWith('/status'))return route.fulfill({json:status});
      const body=route.request().postDataJSON();posts.push({path:url.pathname,body});
      if(failure)return route.fulfill({status:403,json:{error:'メールとパスワードを確かめてね。'}});
      return route.fulfill({json:url.pathname.endsWith('/email')?{challenge:'preview-challenge'}:reply});
    }
    if(/^https?:/.test(url.protocol)&&![mobile,web].includes(url.origin)){external.push(url.origin);return route.abort();}
    return route.continue();
  });
  async function shot(name){await page.screenshot({path:fileURLToPath(new URL(name+'.png',out))});shots.push(name);}
  async function openMobile(screen,scale=1){await page.goto(`${mobile}/review?screen=${screen}&textScale=${scale}`,{timeout:120000});await page.getByTestId('startup-screen').waitFor({state:'hidden',timeout:60000});await page.getByRole('button').first().waitFor({timeout:60000});await page.evaluate(()=>document.fonts.ready);if(scale!==1)await page.evaluate(scale=>{for(const el of document.querySelectorAll('[class*="css-text"],input')){const style=getComputedStyle(el),font=parseFloat(style.fontSize),line=parseFloat(style.lineHeight);el.style.fontSize=`${font*scale}px`;if(Number.isFinite(line))el.style.lineHeight=`${line*scale}px`;}},scale);await page.waitForTimeout(300);}
  for(const screen of ['email','code','password','setup','recover']){
    await openMobile(screen);await shot(`mobile-${screen}`);
    const input=page.getByLabel(screen==='setup'||screen==='recover'?'もう一度、同じパスワード':screen==='code'?'届いた6桁の数字':'パスワード',{exact:true});
    await input.scrollIntoViewIfNeeded();await shot(`mobile-${screen}-fields`);
    if(screen==='code')assert.equal(await input.getAttribute('autocomplete'),'one-time-code');
    else assert.equal(await input.getAttribute('type'),'password');
  }
  await openMobile('email');await page.getByLabel('パスワード',{exact:true}).fill('Cedar-Thread-8');await page.getByRole('button',{name:'6桁の数字を送る',exact:true}).click();await page.getByLabel('届いた6桁の数字',{exact:true}).waitFor();await page.getByLabel('届いた6桁の数字',{exact:true}).fill('123456');assert.equal(await page.getByRole('button',{name:'数字を確かめる',exact:true}).getAttribute('aria-disabled'),null);checks.push('アプリ：メール＋パスワードからコードへ。6桁の自動入力属性と貼り付けを維持');
  await openMobile('setup');await page.getByLabel('新しいパスワード',{exact:true}).fill('Cedar-Thread-8');await page.getByLabel('もう一度、同じパスワード',{exact:true}).fill('Other-Thread-8');await page.getByRole('button',{name:'このパスワードで始める',exact:true}).click();await page.getByText('2つのパスワードを同じにしてね。',{exact:true}).waitFor();checks.push('アプリ：パスワード確認の不一致を表示');await shot('mobile-mismatch');
  await openMobile('recover');assert.equal(await page.getByRole('button',{name:'このパスワードで始める',exact:true}).getAttribute('aria-disabled'),'true');await page.getByRole('button',{name:'タッチして確かめる',exact:true}).click();await page.getByText('読み取れたよ。パスワードを決めるときに、持ち主を確かめるよ。',{exact:true}).waitFor();checks.push('アプリ：復旧でタッチを要求し、確認前は完了ボタンを押せない');
  await page.setViewportSize({width:320,height:667});
  for(const screen of ['email','code','setup','recover','password']){await openMobile(screen,3.2);const input=page.getByLabel(screen==='setup'||screen==='recover'?'もう一度、同じパスワード':screen==='code'?'届いた6桁の数字':'パスワード',{exact:true});await input.scrollIntoViewIfNeeded();await shot(`mobile-${screen}-large`);const box=await input.boundingBox();assert(box.x>=0&&box.x+box.width<=321);}
  checks.push('アプリ：幅320px・文字3.2倍でログイン各画面の入力欄へ到達');
  await page.setViewportSize({width:390,height:844});
  async function openWeb(screen='02'){await page.goto(web+'/dev/preview?s='+screen,{timeout:120000});await page.locator('.r-screen').waitFor();await page.evaluate(()=>document.fonts.ready);await page.addStyleTag({content:'nextjs-portal {display:none !important}'});await page.waitForTimeout(300);}
  await openWeb();await shot('web-email');await page.getByLabel('メールアドレス',{exact:true}).fill('you@example.test');await page.getByLabel('パスワード',{exact:true}).fill('Cedar-Thread-8');failure=true;await page.getByRole('button',{name:'6桁の数字を送る',exact:true}).click();await page.getByText('メールとパスワードを確かめてね。',{exact:true}).waitFor();await shot('web-password-error');failure=false;
  await page.getByRole('button',{name:'6桁の数字を送る',exact:true}).click();const code=page.getByLabel('届いた6桁の数字',{exact:true});await code.waitFor();assert.equal(await code.getAttribute('autocomplete'),'one-time-code');await shot('web-code');await code.fill('123456');await page.getByRole('button',{name:'数字を確かめる',exact:true}).click();await page.waitForTimeout(200);const verify=posts.findLast(x=>x.path.endsWith('/verify'));assert.equal(verify.body.challenge,'preview-challenge');assert(!('password'in verify.body));checks.push('Web：誤パスワードの案内、コード送信、6桁の自動入力、パスワード確認の引継ぎ');
  status={stage:'setup',requiresTag:false,email:'you@example.test'};await openWeb();await page.getByLabel('新しいパスワード',{exact:true}).waitFor();await shot('web-setup');
  status={stage:'password',requiresTag:true,email:'you@example.test'};await openWeb();await page.getByRole('button',{name:'パスワードを忘れた',exact:true}).click();await page.getByLabel('新しいパスワード',{exact:true}).waitFor();await shot('web-recover');assert(await page.getByRole('button',{name:'このパスワードで始める',exact:true}).isDisabled());await page.reload();await page.getByLabel('新しいパスワード',{exact:true}).waitFor();checks.push('Web：パスワード設定と復旧。タッチでページが開き直されても復旧を継続し、タグなしでは完了できない');
  for(const screen of ['progress','contents']) { await openWeb(screen); await page.waitForTimeout(900); assert.equal(await page.locator('a[href^="/p/"]').count(),0); await shot(`web-home-${screen}`); if(screen==='contents'){await page.getByRole('button',{name:'次のページ',exact:true}).click();await page.waitForTimeout(350);await page.getByRole('button',{name:'次のページ',exact:true}).click();await page.waitForTimeout(350);await page.getByText('ここから、旅をはじめよう。',{exact:true}).waitFor();assert.equal(await page.locator('a[href^="/p/"]').count(),0);await shot('web-home-next');} }
  checks.push('Web本棚：途中の旅・空きページに読み取り用のリンクを出さない');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  await writeFile(new URL('validation.json',out),JSON.stringify({screens:shots,checks,errors,external,nativeDevice:false,realAuth:false},null,2)+'\n');console.log(`ログインUI: ${checks.length}項目、${shots.length}枚`);
}finally{clearTimeout(deadline);await browser?.close();expo.kill();next.kill();}
