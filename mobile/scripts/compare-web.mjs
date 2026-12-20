// ウェブの実画面とExpoの画面を同じ390×844で比較する。外部APIにはつながない。
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const require = createRequire(new URL('../../package.json',import.meta.url));
const sharp = require('sharp');
const mobileRequire=createRequire(new URL('../package.json',import.meta.url));
const ts=mobileRequire('typescript'),React=mobileRequire('react'),{renderToStaticMarkup}=mobileRequire('react-dom/server');
const source=await readFile(new URL('../../src/app/p/[pageId]/CookingStep.tsx',import.meta.url),'utf8');
const snippet=source.slice(source.indexOf('const EXPECTED_REPLIES'),source.indexOf('function InsightCard'));
const compiled=ts.transpileModule(snippet,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText;
const exported={};new Function('exports','require',compiled)(exported,mobileRequire);

const output = new URL('../review/1017_02/',import.meta.url);
const base = 'http://localhost:3007';
const server = spawn('node',['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','3007'],{cwd:new URL('../../',import.meta.url),env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',SUPABASE_URL:'',SUPABASE_SERVICE_ROLE_KEY:'',ANTHROPIC_API_KEY:''},stdio:'pipe',detached:true});
let log=''; server.stdout.on('data',(data) => {log+=data;});server.stderr.on('data',(data) => {log+=data;});
let browser;
try {
  let ready=false;
  for(let i=0;i<120;i++){try{ready=(await fetch(`${base}/dev/preview?s=05`)).ok;}catch{} if(ready)break;if(server.exitCode!==null)throw new Error('Nextが終了した');await new Promise((r) => setTimeout(r,500));}
  assert.ok(ready,log.slice(-2000));
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,locale:'ja-JP',reducedMotion:'reduce'});
  await page.clock.setFixedTime(new Date('2026-10-17T00:00:00Z'));
  const errors=[],external=[];page.on('pageerror',(e) => errors.push(e.message));
  await page.route('**/*',async (route) => {
    const url=new URL(route.request().url());
    if(url.origin===base && url.pathname.startsWith('/api/')) return route.fulfill({status:500,json:{error:'画面見本では送信しません'}});
    if(url.protocol==='http:' && url.origin===base) return route.continue();
    if(url.protocol==='data:' || url.protocol==='blob:') return route.continue();
    external.push(url.origin);return route.abort();
  });
  const screens=['15','16','17','19','20','21','22','24'];
  await mkdir(new URL('web/',output),{recursive:true});await mkdir(new URL('comparison/',output),{recursive:true});
  for(const screen of screens) {
    await page.goto(`${base}/dev/preview?s=${screen}`);
    await page.locator('.r-screen').waitFor();await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every((image) => image.complete));
    await page.addStyleTag({content:'nextjs-portal { display:none !important; }'});
    if(screen==='11')await page.waitForTimeout(2200);
    const web=new URL(`web/${screen}.png`,output).pathname, mobile=new URL(`mobile/${screen}.png`,output).pathname;
    await page.screenshot({path:web});
    await sharp({create:{width:780,height:844,channels:4,background:'#fff'}}).composite([{input:web,left:0,top:0},{input:mobile,left:390,top:0}]).png().toFile(new URL(`comparison/${screen}.png`,output).pathname);
    console.log(`比較: ${screen}（左ウェブ・右アプリ、各390×844）`);
  }
  for(const state of ['0','45','85','cross','loop','bound']) {
    const n=state==='0'?0:state==='45'?5:10;
    const items=Array.from({length:n},()=>({kind:'me',text:'旅のこと'}));
    if(['cross','loop','bound'].includes(state))items.push({kind:'insight',reaction:state==='cross'?null:'yes'});
    const html=renderToStaticMarkup(React.createElement(exported.TalkProgress,{items,finished:state==='bound'}));
    await page.evaluate(html=>{document.querySelector('.r-content').innerHTML=html;},html);
    const web=new URL(`web/progress-${state}-cord.png`,output).pathname;
    await page.locator('.r-talk-progress').screenshot({path:web});
    const native=new URL(`mobile/progress-${state}-cord.png`,output).pathname;
    const a=await sharp(web).metadata(),b=await sharp(native).metadata();
    await sharp({create:{width:a.width+b.width,height:Math.max(a.height,b.height),channels:4,background:'#fff'}}).composite([{input:web,left:0,top:0},{input:native,left:a.width,top:0}]).png().toFile(new URL(`comparison/progress-${state}.png`,output).pathname);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  await writeFile(new URL('web-manifest.json',output),JSON.stringify({screens,viewport:{width:390,height:844},comparison:{width:780,height:844,left:'web',right:'Expo Web'},cordStates:['0','45','85','cross','loop','bound'],mock:'APIなしの画面見本。実機の検証ではない。',errors,externalRequests:external},null,2)+'\n');
} finally {await browser?.close();if(server.pid){try{process.kill(-server.pid,'SIGTERM');}catch{}}await writeFile('/tmp/1017-next-review.log',log);}
