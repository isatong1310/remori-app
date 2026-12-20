// mainの23と、依頼が指定した削除画面のソースをモックで描画する。作業範囲外のファイルは変更しない。
import {chromium} from '@playwright/test';
import {spawn,execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../package.json',import.meta.url));
const rootRequire=createRequire(new URL('../../package.json',import.meta.url));
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),ts=require('typescript'),sharp=rootRequire('sharp');
const reference='af0dca08d0a55a8116964b4638594047975a1946',output=new URL('../review/1017_03/',import.meta.url),base='http://localhost:3007';
function compile(source,imports={}){const exports={};const js=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText;new Function('exports','require',js)(exports,name=>imports[name]??require(name));return exports;}
const mascot=compile(await readFile(new URL('../../src/components/remori/Mascot.tsx',import.meta.url),'utf8'));
const ui=compile(await readFile(new URL('../../src/components/remori/ui.tsx',import.meta.url),'utf8'),{'./Mascot':mascot,'next/link':{default:({children,...props})=>React.createElement('a',props,children)}});
const deletionSource=execFileSync('git',['show',`${reference}:src/app/account/delete/DeleteAccount.tsx`],{cwd:new URL('../../',import.meta.url),encoding:'utf8'});
const {DeleteAccount}=compile(deletionSource,{'@/components/remori/ui':ui,'@/app/p/[pageId]/api':{ApiError:Error,callApi:()=>{throw new Error('比較で送信しない');}}});
const server=spawn('node',['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','3007'],{cwd:new URL('../../',import.meta.url),env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',SUPABASE_URL:'',SUPABASE_SERVICE_ROLE_KEY:'',ANTHROPIC_API_KEY:''},stdio:'pipe',detached:true});
let log='',browser;server.stdout.on('data',d=>log+=d);server.stderr.on('data',d=>log+=d);
try{
  let ready=false;for(let i=0;i<120;i++){try{ready=(await fetch(base+'/dev/preview?s=23')).ok;}catch{}if(ready)break;await new Promise(r=>setTimeout(r,500));}assert.ok(ready,log.slice(-2000));
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,locale:'ja-JP',reducedMotion:'reduce'});page.setDefaultTimeout(15000);
  const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===base&&url.pathname.startsWith('/api/'))return route.fulfill({status:500,json:{error:'見本では送信しない'}});if(['http:','https:'].includes(url.protocol)&&url.origin!==base){external.push(url.origin);return route.abort();}return route.continue();});
  for(const dir of ['web','comparison'])await mkdir(new URL(dir+'/',output),{recursive:true});
  for(const scene of ['23','account-delete','account-done']){
    await page.goto(base+'/dev/preview?s=23');await page.locator('.r-screen').waitFor();
    if(scene!=='23'){
      const html=renderToStaticMarkup(React.createElement(DeleteAccount,{email:'you@example.com',initialDone:scene==='account-done'}));
      await page.evaluate(html=>{document.querySelector('.r-screen').outerHTML=html;},html);
    }
    await page.evaluate(()=>document.fonts.ready);await page.waitForFunction(()=>[...document.images].every(i=>i.complete));await page.addStyleTag({content:'nextjs-portal{display:none!important}'});
    const web=new URL(`web/${scene}.png`,output).pathname,mobile=new URL(`mobile/${scene==='23'?'23-quote':scene}.png`,output).pathname;
    await page.screenshot({path:web});
    await sharp({create:{width:780,height:844,channels:4,background:'#fff'}}).composite([{input:web,left:0,top:0},{input:mobile,left:390,top:0}]).png().toFile(new URL(`comparison/${scene}.png`,output).pathname);
    console.log(`比較: ${scene}（左ウェブ・右アプリ、各390×844）`);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  await writeFile(new URL('web-manifest.json',output),JSON.stringify({screens:['23','account-delete','account-done'],eachSide:{width:390,height:844},deletionSource:`claude/account-delete-page ${reference}`,method:'23はNextの実画面。削除は指定ブランチのDeleteAccountとmainの共通UIをReactで静的描画し、同じCSSで表示。ログイン・APIの操作なし。',errors,externalRequests:external},null,2)+'\n');
}finally{await browser?.close();try{process.kill(-server.pid,'SIGTERM');}catch{}await writeFile('/tmp/1017_03-next.log',log);}
