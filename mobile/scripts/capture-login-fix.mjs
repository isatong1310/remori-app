// 開発Webで実際のSignInFlowを操作。SNS・API・NFCはLoginReviewで差し替える。
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const supplied=process.env.LOGIN_REVIEW_BASE, base=supplied||'http://localhost:8098';
const out=new URL('../review/1029_01/screens/',import.meta.url);
await mkdir(out,{recursive:true});
const server=supplied?null:spawn(process.execPath,[fileURLToPath(new URL('../node_modules/expo/bin/cli',import.meta.url)),'start','--web','--port','8098','--max-workers','2'],{cwd:new URL('../',import.meta.url),env:{...process.env,EXPO_OFFLINE:'1',EXPO_NO_DOTENV:'1',EXPO_PUBLIC_SUPABASE_URL:'',EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'',CI:'1'},stdio:'ignore'});
const deadline=setTimeout(()=>{server?.kill();process.exit(1);},300000);
let browser;const checks=[],screenshots=[],errors=[],external=[];
try {
  for(let i=0;i<180;i++){try{if((await fetch(base,{signal:AbortSignal.timeout(2000)})).ok)break;}catch{}if(i===179)throw Error('Expoを起動できませんでした');await new Promise(r=>setTimeout(r,500));}
  browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
  const page=await browser.newPage({locale:'ja-JP',reducedMotion:'reduce'});
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{const url=new URL(route.request().url());if(/^https?:/.test(url.protocol)&&url.origin!==base){external.push(url.origin);return route.abort();}return route.continue();});
  const button=name=>page.getByRole('button',{name,exact:true}),field=name=>page.getByLabel(name,{exact:true});
  const requests=async()=>JSON.parse(await page.getByTestId('login-review-requests').getAttribute('aria-label'));
  const posts=async()=>(await requests()).filter(x=>x.path==='password');
  const command=async name=>page.evaluate(detail=>window.dispatchEvent(new CustomEvent('login-review',{detail})),name);
  async function open(scenario,platform='android',scale=1){
    await page.setViewportSize(scale===1?platform==='ios'?{width:390,height:844}:{width:360,height:800}:{width:320,height:667});
    await page.goto(`${base}/review?screen=login-${scenario}-${platform}&safeTop=${platform==='ios'?47:24}&safeBottom=${platform==='ios'?34:24}&textScale=${scale}`,{timeout:120000});
    await page.getByTestId('startup-screen').waitFor({state:'hidden',timeout:60000});await button('Googleで続ける').waitFor({timeout:60000});await page.evaluate(()=>document.fonts.ready);
  }
  async function shot(name){await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(400);await page.screenshot({path:fileURLToPath(new URL(`${name}.png`,out))});screenshots.push(name);}
  async function fill(value='Cedar-Thread-8',confirmation=value){await field('新しいパスワード').fill(value);await field('もう一度、同じパスワード').fill(confirmation);}
  async function scan(name){await button('タッチして始める').click();await button('読み取りをやめる').waitFor();await command(name);}
  for(const platform of ['android','ios']){
    await open('setup',platform);await shot(`${platform}-01-provider`);
    await button(platform==='ios'?'Appleで続ける':'Googleで続ける').click();await field('新しいパスワード').waitFor();
    assert.equal(await button('タッチして始める').count(),0);await shot(`${platform}-02-password`);
    await fill('short');await button('次へ・REMORIにタッチ').click();await page.getByText('パスワードは8文字以上にしてね。',{exact:true}).waitFor();
    await fill('Cedar-Thread-8','different-word-8');await button('次へ・REMORIにタッチ').click();await page.getByText('2つのパスワードを同じにしてね。',{exact:true}).waitFor();
    await fill();await button('次へ・REMORIにタッチ').click();await button('タッチして始める').waitFor();assert.equal(await field('新しいパスワード').count(),0);assert.equal((await posts()).length,0);await shot(`${platform}-03-touch`);
    await button('パスワードを直す').click();assert.equal(await field('新しいパスワード').inputValue(),'Cedar-Thread-8');await button('次へ・REMORIにタッチ').click();
    await command('refresh');await page.waitForTimeout(100);assert.equal((await requests()).filter(x=>x.path==='status').length,1);
    await button('タッチして始める').click();await button('読み取りをやめる').waitFor();await shot(`${platform}-04-reading`);await button('読み取りをやめる').click();await button('タッチして始める').waitFor();assert.equal((await posts()).length,0);
    await scan('page');await page.getByText('自分のREMORIの底に、スマホをかざしてね。',{exact:true}).waitFor();assert.equal((await posts()).length,0);
    await scan('other');await page.getByText('自分のREMORIの底に、スマホをかざしてね。',{exact:true}).waitFor();assert.equal((await posts()).length,1);
    await scan('remori');await page.getByRole('heading',{name:'ログインできたよ。'}).waitFor();
    const sent=(await posts()).at(-1);assert.deepEqual(sent.body,{password:'Cedar-Thread-8',mode:'setup',tag:{kind:'remori',id:'owned-remori'}});assert.equal(sent.accessToken,'refreshed-review-token');
    checks.push(`${platform}: SNS→パスワード→REMORI。短い・不一致を拒否、戻って訂正、トークン更新でも手順保持、読取取消・ページ拒否・他人のREMORI拒否・再試行。所有確認前の送信なし`);
  }
  await open('retry');await button('Googleで続ける').click();await button('もう一度確かめる').waitFor();await shot('android-status-error');await button('もう一度確かめる').click();await field('新しいパスワード').waitFor();assert.equal((await requests()).filter(x=>x.path==='status').length,2);checks.push('status通信失敗から専用ボタンで再試行');
  await open('slow');await button('Googleで続ける').click();await page.getByLabel('ログインを確認中',{exact:true}).waitFor();await shot('android-status-loading');await button('最初からログインする').click();await button('Googleで続ける').waitFor();await command('status');await page.waitForTimeout(100);assert.equal(await field('新しいパスワード').count(),0);checks.push('確認中を表示。やり直した後の遅いstatus応答を無視');
  await open('expired');await button('Googleで続ける').click();await page.getByText('時間がたったみたい。最初からログインしてね。',{exact:true}).waitFor();await button('最初からログインする').click();await button('Googleで続ける').waitFor();checks.push('SNS確認の期限切れを表示し、やり直せる');
  await open('fresh');await button('Googleで続ける').click();await field('新しいパスワード').waitFor();await fill();await button('このパスワードで始める').click();await page.getByRole('heading',{name:'ログインできたよ。'}).waitFor();assert(!('tag'in(await posts())[0].body));checks.push('所有物がまだない新規アカウントは不要な所有確認なしで設定を完了');
  await open('existing');await button('Googleで続ける').click();await button('ログインする').waitFor();await field('パスワード').fill('Cedar-Thread-8');await shot('android-existing-password');await button('ログインする').click();await page.getByRole('heading',{name:'ログインできたよ。'}).waitFor();assert.deepEqual((await posts())[0].body,{password:'Cedar-Thread-8',mode:'login'});checks.push('設定済みの人は従来どおりREMORIパスワードを確認');
  await open('existing');await button('Googleで続ける').click();await button('ログインする').waitFor();await button('パスワードを忘れた').click();await fill();await button('次へ・REMORIにタッチ').click();assert.equal((await posts()).length,0);await scan('remori');await page.getByRole('heading',{name:'ログインできたよ。'}).waitFor();assert.equal((await posts())[0].body.mode,'recover');checks.push('再設定もパスワード→REMORI。recoverとタグを一緒に送信');
  await open('setup');await button('はじめて・パスワードを決める').click();await field('メールアドレス').fill('you@example.com');await button('6桁の数字を送る').click();await field('届いた6桁の数字').fill('123456');assert.equal(await field('届いた6桁の数字').getAttribute('autocomplete'),'one-time-code');await button('数字を確かめる').click();await field('新しいパスワード').waitFor();checks.push('メールの6桁確認からも同じ設定へ。自動入力属性を維持');
  await open('setup','ios',3.2);await button('Googleで続ける').click();await field('新しいパスワード').waitFor();
  async function enlarge(){await page.evaluate(()=>{for(const e of document.querySelectorAll('[class*="css-text"],input')){if(e.dataset.scaled)continue;e.dataset.scaled='1';const s=getComputedStyle(e),f=parseFloat(s.fontSize),l=parseFloat(s.lineHeight);e.style.fontSize=`${f*3.2}px`;if(Number.isFinite(l))e.style.lineHeight=`${l*3.2}px`;}});}
  await enlarge();await fill();await field('もう一度、同じパスワード').scrollIntoViewIfNeeded();await shot('ios-password-large');await button('次へ・REMORIにタッチ').click();await enlarge();await button('タッチして始める').scrollIntoViewIfNeeded();await shot('ios-touch-large');const box=await button('タッチして始める').boundingBox();assert(box.x>=0&&box.x+box.width<=321);checks.push('幅320px・文字3.2倍でパスワード入力とタッチ操作へ到達');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  await writeFile(new URL('../review/1029_01/ui-results.json',import.meta.url),JSON.stringify({checks,screenshots,errors,external,note:'React Native Webで実コンポーネントを操作。SNS・API・NFCは差し替え。実機の認証・電波・OSの読取画面は未検証。iOS開始画面のAppleボタンは開発Web用の代替表示。'},null,2)+'\n');
  console.log(JSON.stringify({checks:checks.length,screenshots:screenshots.length,errors:errors.length,external:external.length}));
}finally{await browser?.close();server?.kill();clearTimeout(deadline);}
