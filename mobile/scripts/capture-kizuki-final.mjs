import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const out=fileURLToPath(new URL('../review/1030_10/',import.meta.url));
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,channel:'chrome'});
const results=[];
const actualData=JSON.parse(await readFile(`${out}/round-4-view.json`,'utf8'));
try {
  for(const [device,width,height] of [['iphone',390,844],['android',412,915]]) {
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await page.route('**/*',route=>{const u=new URL(route.request().url());return ['localhost','127.0.0.1'].includes(u.hostname)||['data:','blob:'].includes(u.protocol)?route.continue():route.abort();});
    const actual=process.argv.includes('--actual');
    for(const mode of actual?['actual-student','actual-worker','actual-solo']:['graph-1','graph-3','graph-6','failed','old-failed','empty-question','corrected']) {
      await page.goto(`http://localhost:8140/review?screen=inner-final-${mode}`,{waitUntil:'networkidle'});
      await page.evaluate(()=>document.fonts.ready);
      await page.locator('[data-testid="thread"], [data-testid="now-card"], [data-testid="now-empty"]').first().waitFor({timeout:90000});
      const shot=async name=>{
        await page.screenshot({path:`${out}/${device}-${name}.png`});
        const layout=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,photos:document.querySelectorAll('[data-testid^="thread-photo-"]').length,knots:document.querySelectorAll('[data-testid^="thread-knot-"]').length,links:document.querySelectorAll('[data-testid^="thread-link-"][role="button"]').length}));
        results.push({device,mode:name,...layout,errors:[...errors]});
        if(layout.overflow||errors.length)throw Error(`${device}/${name}: 描画に問題`);
      };
      await shot(mode);
      if(mode.startsWith('actual-')) {
        const home=actualData.participants.find(p=>p.id===mode.replace('actual-','')).home;
        const last=results.at(-1);
        if(last.knots!==(home.thread??[]).length||last.links!==(home.connections??[]).length||last.photos!==0)throw Error('実結果に結び目・糸・写真の過不足がある');
        if(last.links) {
          await page.getByTestId('thread-link-1').click();
          await page.getByTestId('thread-link-detail').scrollIntoViewIfNeeded();
          await shot(`${mode}-detail`);
        }
      }
      if(mode==='graph-6') {
        await page.getByTestId('thread-link-2').click();
        await page.getByTestId('thread-link-detail').scrollIntoViewIfNeeded();
        await shot('graph-detail');
        await page.getByTestId('thread-knot-3').click();
        await page.getByTestId('thread-detail').scrollIntoViewIfNeeded();
        await shot('trip-detail');
      }
      if(mode==='failed') {
        await page.getByRole('button',{name:'もう一度、確かめる',exact:true}).click();
        await page.getByRole('alert').waitFor();await shot('retry-error');
        await page.getByRole('button',{name:'もう一度、確かめる',exact:true}).click();
        await page.getByTestId('now-card').waitFor();await shot('retry-success');
      }
      if(mode==='empty-question' && await page.getByRole('button',{name:'この問いを持っていく',exact:true}).count())throw Error('空の問いを持ち出せる');
    }
    await page.close();
  }
} finally {
  await browser.close();
  await writeFile(`${out}/${process.argv.includes('--actual')?'actual':'screen'}-checks.json`,JSON.stringify({environment:'Expo Web。iPhone/Android相当の画面寸法。実機ではない。外部通信遮断。',results},null,2)+'\n');
}
