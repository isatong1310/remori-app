import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out=fileURLToPath(new URL('../review/1030_07/',import.meta.url));
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,channel:'chrome'});
const results=[];
try {
  for(const [device,width,height] of [['iphone',390,844],['android',412,915]]) {
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await page.route('**/*',route=>{const url=new URL(route.request().url());return ['localhost','127.0.0.1'].includes(url.hostname)||['data:','blob:'].includes(url.protocol)?route.continue():route.abort();});
    async function open(mode,scale=1) {
      await page.goto(`http://localhost:8130/review?screen=inner-deep-${mode}&textScale=${scale}`,{waitUntil:'networkidle'});
      await page.evaluate(()=>document.fonts.ready);
      await page.locator('[data-testid="now-card"], [data-testid="thread"], [data-testid="pending-question"], [data-testid="answer-comparison"]').first().waitFor({timeout:90000});
    }
    async function shot(name) {
      await page.screenshot({path:`${out}/${device}-${name}.png`});
      const horizontal=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
      results.push({device,screen:name,horizontalOverflow:horizontal,errors:[...errors]});
      if(horizontal||errors.length)throw Error(`${device}/${name}: 描画に問題`);
    }
    const actual=process.argv.includes('--actual');
    const modes=actual?['actual-finding','actual-graph','actual-comparison']:process.argv.includes('--journey')?['register','start']:['home','finding','graph-1','graph-3','graph-6','question','comparison'];
    for(const mode of modes) {
      await open(mode);
      if(mode==='actual-finding') {
        await page.getByTestId('now-toggle').click();
        if(await page.getByTestId('now-change').count())throw Error('訂正済みの変化を表示している');
      }
      await shot(mode);
      if(mode==='graph-6'){await page.getByTestId('thread-knot-3').click();await page.getByTestId('thread-detail').scrollIntoViewIfNeeded();await shot('graph-detail');}
    }
    if(actual){await page.close();continue;}
    if(process.argv.includes('--journey')){await page.close();continue;}
    await open('retry');
    await page.getByRole('button',{name:'ちょっと違う',exact:true}).click();
    await page.getByRole('button',{name:'場面の受け取り方',exact:true}).click();
    await page.getByRole('textbox').fill('ひとりでいたい、という意味ではなかったよ。');
    await page.getByRole('button',{name:'この答えを伝える',exact:true}).click();
    await page.getByRole('alert').waitFor();
    await shot('feedback-retry');
    await page.getByRole('button',{name:'この答えを伝える',exact:true}).click();
    await page.getByTestId('now-feedback').waitFor({state:'detached'});
    await page.getByRole('button',{name:'今の答えも添える',exact:true}).click();
    await page.getByRole('button',{name:'どっちも',exact:true}).click();
    await page.getByRole('button',{name:'この問いを持っていく',exact:true}).click();
    await page.getByText('次の旅を話すとき、この問いをまた聞くね。',{exact:true}).waitFor();
    await shot('carried');
    await open('finding',1.8);await page.getByRole('button',{name:'ちょっと違う',exact:true}).click();await shot('large-layout');
    await page.close();
  }
} finally {await browser.close();await writeFile(`${out}/${process.argv.includes('--actual')?'actual':process.argv.includes('--journey')?'journey':'interaction'}-results.json`,JSON.stringify({environment:'Expo Web。iPhone/Android相当のビューポート。実機ではない。',results},null,2)+'\n');}
