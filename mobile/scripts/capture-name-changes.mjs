import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const base=process.env.NAME_CHANGES_REVIEW_BASE||'http://localhost:8094';
const out=new URL('../review/1022_04/',import.meta.url);
// 終了する撮影処理の子として起動する。成功・失敗のどちらでも片づける。
const server=process.env.NAME_CHANGES_REVIEW_BASE?null:spawn(process.execPath,[fileURLToPath(new URL('../node_modules/expo/bin/cli',import.meta.url)),'start','--web','--port','8094'],{windowsHide:true,stdio:'pipe',env:{...process.env,EXPO_OFFLINE:'1',EXPO_NO_DOTENV:'1',EXPO_PUBLIC_SUPABASE_URL:'',EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'',CI:'1'}});
server?.stdout.on('data',()=>{});
server?.stderr.on('data',data=>process.stderr.write(data));
let browser;
const screenshots=[],errors=[],external=[],checks=[];
try {
  let ready=false;
  for(let attempt=0;attempt<120;attempt++) {
    try {if((await fetch(base,{signal:AbortSignal.timeout(2000)})).ok){ready=true;break;}}catch{}
    if(server&&server.exitCode!==null)throw Error('Expoが終了しました');
    await new Promise(resolve=>setTimeout(resolve,500));
  }
  assert.ok(ready,'Expoの起動');
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,locale:'ja-JP',reducedMotion:'reduce'});
  page.setDefaultTimeout(30000);
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(/^https?:/.test(request.url())&&!request.url().startsWith(base))external.push(request.url());});
  await mkdir(out,{recursive:true});
  const shot=async name=>{
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForFunction(()=>[...document.images].every(image=>image.complete));
    await page.screenshot({path:fileURLToPath(new URL(`${name}.png`,out))});screenshots.push(name);
  };
  const open=async(mode,{reset=true,scale=1}={})=>{
    if(reset&&page.url().startsWith(base))await page.evaluate(()=>localStorage.clear());
    await page.goto(`${base}/review?screen=name-changes-${mode}&textScale=${scale}`);
    await page.waitForFunction(()=>globalThis.nameChangesReview);
    await page.evaluate(()=>document.fonts.ready);
  };
  const click=label=>page.getByRole('button',{name:label,exact:true}).click();
  const input=()=>page.getByRole('textbox',{name:'きみの名前を教えて',exact:true});
  const save=()=>page.getByRole('button',{name:'これで呼んでね',exact:true});
  const reflect=async()=>{await click('ぼくが覚えていることをひらく');await page.getByText('変わってきたこと（かも）',{exact:true}).waitFor();};
  const calls=path=>page.evaluate(path=>globalThis.nameChangesReview.calls.filter(call=>call.path===path),path);
  for(const [width,height] of [[390,844],[375,667]]) {
    console.log(`画面・操作を確認: ${width}×${height}`);
    await page.setViewportSize({width,height});
    await open('setup');await click('この名前で、はじめる');await input().waitFor();
    assert.equal(await page.getByRole('button',{name:'あとで',exact:true}).count(),0);
    assert.equal(await save().isDisabled(),true);
    await input().fill('あ'.repeat(13));assert.equal(await save().isDisabled(),true);
    await input().fill('👨‍👩‍👧‍👦'.repeat(12));assert.equal(await save().isDisabled(),true);
    await input().fill('👨‍👩‍👧‍👦'.repeat(5));assert.equal(await save().isEnabled(),true);
    await input().fill('あおい');await shot(`name-setup-${width}`);
    await save().evaluate(button=>{button.click();button.click();});
    await input().waitFor({state:'hidden'});
    assert.equal((await calls('/api/owner/name')).length,1);
    assert.equal((await calls('/api/owner/self-name')).length,1);
    assert.deepEqual((await calls('/api/owner/self-name'))[0].body,{name:'あおい'});

    await open('prompt');await input().waitFor();await shot(`name-once-${width}`);await click('あとで');
    await open('prompt',{reset:false});await page.getByText('おかえり。',{exact:true}).waitFor();
    assert.equal(await input().count(),0);
    await open('other-owner',{reset:false});await input().waitFor();await click('あとで');

    await open('account');await click('きみの名前を教えて');await input().fill('あおい');await shot(`name-account-${width}`);
    await click('これで呼んでね');await input().waitFor({state:'hidden'});
    assert.equal((await calls('/api/owner/self-name')).length,1);
    await click('戻る');await page.getByText('おかえり。',{exact:true}).waitFor();assert.equal(await input().count(),0);

    await open('name-error');await input().fill('あおい');await click('これで呼んでね');
    await page.getByRole('alert').waitFor();assert.equal(await page.getByRole('alert').innerText(),'12文字までの名前で、教えてね。');
    await page.waitForFunction(()=>{const alert=document.querySelector('[role="alert"]');return alert&&alert.getBoundingClientRect().bottom<document.querySelector('[role="button"][aria-label="これで呼んでね"]').getBoundingClientRect().top;});
    assert.equal(await input().inputValue(),'あおい');await shot(`name-error-${width}`);

    for(const [choice,tag,file] of [['合ってる','確かめた','yes'],['ちょっと違う','ちょっと違う','partly'],['違う',null,'no']]) {
      await open('changes');await reflect();
      if(file==='yes')await shot(`changes-before-${width}`);
      await page.getByRole('button',{name:choice,exact:true}).evaluate(button=>{button.click();button.click();});
      await page.getByTestId('change-nod').waitFor();
      if(tag)await page.getByText(tag,{exact:true}).waitFor();
      else assert.equal(await page.getByTestId('change-preview-change').count(),0);
      assert.equal((await calls('/api/kizuki')).length,1);
      assert.equal((await calls('/api/kizuki'))[0].proof,'preview-proof');
      assert.equal((await calls('/api/kizuki'))[0].bearer,'Bearer preview-only');
      await shot(`changes-${file}-${width}`);
      await click('閉じる');await click('ぼくが覚えていることをひらく');
      if(tag){await page.getByText(tag,{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'合ってる',exact:true}).count(),0);}
      else assert.equal(await page.getByTestId('change-preview-change').count(),0);
    }
    await open('changes-error');await reflect();await click('合ってる');await page.getByRole('alert').waitFor();await shot(`changes-error-${width}`);
    assert.equal(await page.getByTestId('change-nod').count(),0);
    assert.equal(await page.getByTestId('change-preview-change').count(),1);
    await open('changes-stale');await reflect();await click('合ってる');
    await page.waitForFunction(()=>globalThis.nameChangesReview.calls.some(call=>call.path==='/api/home'));
    await page.getByText('おかえり。',{exact:true}).waitFor();
    assert.equal((await calls('/api/home')).length,1);await shot(`changes-refreshed-${width}`);
  }
  checks.push('初回のREMORI命名→本人の名前→旅の登録','空白・13字を送らず、家族の絵文字12個を受け付ける','名前の連打を1回にする','あとで→画面再読込でも案内しない・別アカウントは案内','アカウントから変更→ホームで再案内しない','400の言葉と入力保持・エラーがボタンの下に隠れない','3種類の回答・札・非表示・再オープン','回答連打を1回にする・Bearerとしるし','400で成功のうなずきを出さない','409のあとホームを1回読む');
  await open('unnamed');await page.getByText('おかえり。',{exact:true}).waitFor();assert.equal(await input().count(),0);checks.push('REMORIを命名前のホームでは本人の名前を先に聞かない');
  await open('persist');await reflect();await click('違う');await page.getByTestId('change-nod').waitFor();
  await open('persist',{reset:false});await click('ぼくが覚えていることをひらく');
  assert.equal(await page.getByTestId('change-preview-change').count(),0);checks.push('違うを保存した見本サーバーから再取得してもカードが出ない');

  const enlarge=async()=>page.evaluate(()=>{
    const rows=[...document.querySelectorAll('[class*="css-text"],input,textarea')].map(el=>({el,style:getComputedStyle(el)})).map(({el,style})=>({el,font:parseFloat(style.fontSize),line:parseFloat(style.lineHeight)}));
    for(const {el,font,line}of rows){el.style.fontSize=`${font*2}px`;if(Number.isFinite(line))el.style.lineHeight=`${line*2}px`;}
  });
  await page.setViewportSize({width:375,height:667});
  await open('prompt',{scale:2});await input().fill('あおい');await enlarge();await save().scrollIntoViewIfNeeded();await shot('name-large-text');await click('これで呼んでね');await input().waitFor({state:'hidden'});
  await open('changes',{scale:2});await reflect();await enlarge();await page.getByRole('button',{name:'ちょっと違う',exact:true}).scrollIntoViewIfNeeded();await shot('changes-large-text');await click('ちょっと違う');await page.getByTestId('change-nod').waitFor();checks.push('375px・文字2倍で名前と回答のボタンまでスクロールして操作');
  // 通常の動きでも、うなずきの表示と解除後の札を確かめる。
  await page.emulateMedia({reducedMotion:'no-preference'});await open('changes');await reflect();await click('合ってる');await page.getByTestId('change-nod').waitFor();await shot('changes-motion');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  await writeFile(new URL('validation.json',out),JSON.stringify({fixture:true,screenshots,checks,errors,external,viewports:[[390,844],[375,667]],textScaleMethod:'ReviewTextScale + Web Text/Input倍率（OS実測ではない）'},null,2)+'\n');
  console.log(`確認完了: ${screenshots.length}枚`);
} finally {
  await browser?.close();
  if(server&&server.exitCode===null){
    if(process.platform==='win32'){const killer=spawn('taskkill',['/pid',String(server.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});await new Promise(resolve=>killer.once('exit',resolve));}
    else server.kill('SIGTERM');
  }
}
