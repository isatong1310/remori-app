import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const base=process.env.HOME_REVIEW_BASE || 'http://localhost:8089', out=new URL('../review/1017_05/',import.meta.url);
const outputPath=(name)=>fileURLToPath(new URL(name,out));
const phase=Number(process.env.HOME_REVIEW_PHASE||3);
// Windowsでもシェルを介さずExpoを起動する。既存サーバー指定時は起動・終了しない。
const server=process.env.HOME_REVIEW_BASE ? null : spawn(process.execPath,[fileURLToPath(new URL('../node_modules/expo/bin/cli',import.meta.url)),'start','--web','--port','8089'],{env:{...process.env,EXPO_OFFLINE:'1',EXPO_NO_DOTENV:'1',EXPO_PUBLIC_SUPABASE_URL:'',EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'',CI:'1'},stdio:'pipe',detached:process.platform!=='win32',windowsHide:true});
server?.stderr.on('data',d=>process.stderr.write(d));
let browser;
try{
  for(let i=0;i<120;i++){try{if((await fetch(base)).ok)break;}catch{}if(server && server.exitCode!==null)throw Error('Expo終了');await new Promise(r=>setTimeout(r,500));}
  browser=await chromium.launch({channel:process.platform==='win32'&&!process.env.CHROMIUM_PATH?'msedge':undefined,executablePath:process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,locale:'ja-JP',reducedMotion:'reduce'}), page=await context.newPage();
  page.setDefaultTimeout(20000);
  const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(base))external.push(r.url());});
  await mkdir(out,{recursive:true});
  const shot=async(name)=>{await page.evaluate(()=>document.fonts.ready);await page.waitForFunction(()=>[...document.images].filter(i=>{const r=i.getBoundingClientRect();return r.left<innerWidth&&r.right>0&&r.top<innerHeight&&r.bottom>0;}).every(i=>i.complete));await page.screenshot({path:outputPath(name+'.png')});};
  const open=async(screen='home-design')=>{await page.goto(`${base}/review?screen=${screen}`);await page.getByRole('heading',{name:'おかえり。'}).waitFor();await page.evaluate(()=>document.fonts.ready);};
  const fixed=async(height)=>{
    const account=await page.getByRole('button',{name:'アカウント',exact:true}).boundingBox();assert.ok(account.y>=44&&account.y+account.height<=height-34,'アカウント入口が安全領域の中に収まる');
    const bounds=await page.getByRole('button',{name:'行った場所をひらく',exact:true}).boundingBox();assert.ok(bounds.y+bounds.height<=height-34,'地図入口が安全領域の上に収まる');
    const overflow=await page.getByTestId('home-fixed').evaluate(el=>({client:el.clientHeight,scroll:el.scrollHeight}));assert.ok(overflow.scroll<=overflow.client+1,JSON.stringify(overflow));
    for(const button of await page.getByRole('button').all()){const b=await button.boundingBox();if(b)assert.ok(b.height>=44&&b.width>=44,await button.getAttribute('aria-label'));}
    assert.equal(await page.locator('a[href*="/p/"]').count(),0);
  };
  for(const [width,height] of [[390,844],[375,667]]){
    await page.setViewportSize({width,height});await open();await fixed(height);await shot(`01-home-${width}x${height}`);
    await page.getByRole('button',{name:'一冊目を抱える',exact:true}).click();await page.getByRole('button',{name:'一冊目の目次を見る',exact:true}).click();await page.getByRole('heading',{name:'一冊目の目次',exact:true}).waitFor();await shot(`contents-${width}x${height}`);
    assert.equal(await page.locator('video').count(),0);assert.equal(await page.locator('a[href*="/p/"]').count(),0);
    await page.getByRole('button',{name:'閉じる',exact:true}).click();await page.getByRole('button',{name:'一冊目の目次を見る',exact:true}).waitFor();
    if(phase>=2){await page.getByRole('button',{name:'ぼくが覚えていることをひらく'}).click();await page.getByRole('heading',{name:'くり返し見えてきたこと'}).waitFor();await shot(`02-reflection-${width}x${height}`);await page.getByTestId('home-sheet-scroll').evaluate(el=>{el.scrollTop=el.scrollHeight;});await page.getByText('同じ場所で感じた変化を、大切にしているのかも。',{exact:true}).waitFor();await shot(`reflection-end-${width}x${height}`);const close=await page.getByRole('button',{name:'閉じる',exact:true}).boundingBox();assert.ok(close.y>=44);await page.getByRole('button',{name:'閉じる',exact:true}).click();await page.getByRole('button',{name:'一冊目の目次を見る',exact:true}).waitFor();}
    if(phase>=3){await page.getByRole('button',{name:'行った場所をひらく'}).click();await page.getByTestId('home-map').waitFor();await page.waitForTimeout(600);const lastPlace=await page.getByText('江の島',{exact:true}).last().boundingBox();assert.ok(lastPlace.y+lastPlace.height<=height-34,'場所の一覧まで表示');await shot(`03-places-${width}x${height}`);await page.getByRole('button',{name:'閉じる',exact:true}).click();await page.getByRole('button',{name:'一冊目の目次を見る',exact:true}).waitFor();}
    for(const screen of ['home-single','home-empty','home-reflection-unavailable','home-long','home-many','home-loading','home-error']){await open(screen);if(!['home-loading','home-error'].includes(screen))await fixed(height);if(['home-single','home-empty'].includes(screen))assert.equal(await page.getByText('本棚',{exact:true}).count(),0);await shot(`${screen}-${width}x${height}`);}
    for(const screen of ['home-design','home-loading','home-error']){
      await open(screen);await page.getByRole('button',{name:'アカウント',exact:true}).click();
      await page.getByRole('button',{name:'アカウントを消す',exact:true}).waitFor();
      await page.getByRole('button',{name:'ログアウト',exact:true}).waitFor();
      await page.getByRole('button',{name:'戻る',exact:true}).click();
      await page.getByRole('heading',{name:'おかえり。'}).waitFor();
    }
    await open();await page.getByRole('button',{name:'アカウント',exact:true}).click();
    await page.getByRole('button',{name:'アカウントを消す',exact:true}).click();
    assert.equal(await page.getByRole('button',{name:'アカウントを消す',exact:true}).isDisabled(),true);
    for(const screen of ['home-design','home-locked']){
      await page.goto(`${base}/review?screen=${screen}`);await page.getByRole('button',{name:'アカウント',exact:true}).click();
      await page.getByRole('button',{name:'ログアウト',exact:true}).click();
      await page.getByRole('button',{name:'ぼくと、はじめよう',exact:true}).waitFor();
    }
  }
  if(phase>=2){
    await page.setViewportSize({width:390,height:844});await open('home-long');
    await page.getByRole('button',{name:'ぼくが覚えていることをひらく'}).click();
    assert.equal(await page.getByTestId('home-sheet').evaluate(el=>getComputedStyle(el).transform),'none','動きを減らす設定では移動しない');
    assert.ok((await page.getByTestId('home-sheet-scroll').evaluate(el=>el.scrollHeight))>1000,'長文を省略せずシートで読む');await shot('reflection-long');
    await page.emulateMedia({reducedMotion:'no-preference'});await open();
    await page.getByRole('button',{name:'ぼくが覚えていることをひらく'}).click();
    await page.getByTestId('home-sheet').waitFor();
    const firstY=await page.getByTestId('home-sheet').evaluate(el=>new DOMMatrixReadOnly(getComputedStyle(el).transform).m42);
    assert.ok(firstY>0,'通常設定ではシートが下から開く');
    await page.waitForTimeout(350);
    assert.equal(await page.getByTestId('home-sheet').evaluate(el=>Math.round(new DOMMatrixReadOnly(getComputedStyle(el).transform).m42)),0,'280msの移動が終わる');
    await page.getByRole('button',{name:'閉じる',exact:true}).click();await page.getByTestId('home-sheet').waitFor({state:'hidden'});
    await page.emulateMedia({reducedMotion:'reduce'});
  }
  const original=new URL('../../docs/requests/1017_05.png',import.meta.url);
  // 比較画像も同じブラウザーで合成し、リポジトリ外のsharpに依存しない。
  const comparison = await context.newPage();
  const reference = (await readFile(original)).toString('base64');
  for (const [i, x] of [[1,112],[2,964],[3,1816]]) {
    if (i > phase) continue;
    const name = ['', 'home', 'reflection', 'places'][i];
    for (const [width, height] of [[390,844],[375,667]]) {
      const actual = (await readFile(outputPath(`0${i}-${name}-${width}x${height}.png`))).toString('base64');
      const png = await comparison.evaluate(async ({ reference, actual, x, width, height }) => {
        const load = (data) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = `data:image/png;base64,${data}`; });
        const [left, right] = await Promise.all([load(reference), load(actual)]);
        const canvas = document.createElement('canvas'); canvas.width = 390 + width; canvas.height = 844;
        const ctx = canvas.getContext('2d'); ctx.fillStyle = '#f7f2ea'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(left, x, 526, 780, 1690, 0, 0, 390, 844); ctx.drawImage(right, 390, 0, width, height);
        return canvas.toDataURL('image/png').split(',')[1];
      }, { reference, actual, x, width, height });
      await writeFile(outputPath(`compare-0${i}${width === 375 ? '-375x667' : ''}.png`), Buffer.from(png, 'base64'));
    }
  }
  await comparison.close();
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  await writeFile(new URL('manifest.json',out),JSON.stringify({sizes:['390x844','375x667'],phase,errors,external,checks:['ホームの縦スクロールなし','44px以上の操作領域','アカウント入口が安全領域内に収まる','HomeEntry・開いたホームからアカウントとログアウトへ進める','読込中・読込失敗からもアカウントへ進み戻れる','開いたホームから削除確認へ進める・確認前は送信不可','一冊では本棚なし','目次から中身へ進めない','本の選択を閉じたあとも保持','長文の全文をシートで表示','通常時は約280ms・動きを減らす設定では移動なし','地図と場所別件数の一覧が両寸法に収まる']},null,2)+'\n');
  console.log(`ホーム①〜${phase}：2寸法の見本・操作・比較を確認`);
}finally{await browser?.close();if(server?.pid){try{if(process.platform==='win32')server.kill();else process.kill(-server.pid,'SIGTERM');}catch{}}}
