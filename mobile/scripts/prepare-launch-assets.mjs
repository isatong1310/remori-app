import { chromium } from '@playwright/test';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { renderStartupSplash } from './startup-assets.mjs';

// 既存の絵を描き直さず、透明なキャンバス上で等比拡縮・中央配置する。
const source = await readFile(new URL('../assets/remori/normal.webp', import.meta.url));
const previous = await readFile(new URL('../assets/icon.png', import.meta.url));
const out = new URL('../review/1017_07/launch/', import.meta.url);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: process.platform === 'win32' && !process.env.CHROMIUM_PATH ? 'msedge' : undefined, executablePath: process.env.CHROMIUM_PATH });
try {
  const splash = await renderStartupSplash(browser);
  const page = await browser.newPage();
  const result = await page.evaluate(async ({ source, previous, splash }) => {
    const load = async (base64, type) => { const image = new Image(); image.src = `data:image/${type};base64,${base64}`; await image.decode(); return image; };
    const [art, old, launch] = await Promise.all([load(source, 'webp'), load(previous, 'png'), load(splash, 'png')]);
    const canvas = (width, height = width) => { const el = document.createElement('canvas'); el.width = width; el.height = height; return el; };
    const png = el => el.toDataURL('image/png').split(',')[1];
    const original = canvas(art.width, art.height), ctx = original.getContext('2d'); ctx.drawImage(art, 0, 0);
    const pixels = ctx.getImageData(0,0,art.width,art.height).data;
    let left=art.width, top=art.height, right=0, bottom=0;
    for(let y=0;y<art.height;y++)for(let x=0;x<art.width;x++)if(pixels[(y*art.width+x)*4+3]) {left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
    const cx=(left+right+1)/2,cy=(top+bottom+1)/2;
    let sourceRadius=0;
    for(let y=0;y<art.height;y++)for(let x=0;x<art.width;x++)if(pixels[(y*art.width+x)*4+3])sourceRadius=Math.max(sourceRadius,Math.hypot(x+.5-cx,y+.5-cy));
    const size=1024, safeRadius=size*33/108, scale=(safeRadius-12)/sourceRadius;
    const foreground=canvas(size), fg=foreground.getContext('2d');
    fg.imageSmoothingQuality='high'; fg.drawImage(art,size/2-cx*scale,size/2-cy*scale,art.width*scale,art.height*scale);
    const after=fg.getImageData(0,0,size,size).data;
    let outside=0, visible=0, radius=0;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(after[(y*size+x)*4+3]) { visible++;const r=Math.hypot(x+.5-size/2,y+.5-size/2);radius=Math.max(radius,r);if(r>safeRadius)outside++; }
    // 実機のスクリーンショットではなく、設定とマスクによる描画見本。
    const preview=canvas(1100,760), p=preview.getContext('2d');p.fillStyle='#f5f1ea';p.fillRect(0,0,1100,760);
    p.fillStyle='#332d2b';p.font='bold 22px sans-serif';p.fillText('Android アイコン：同じ絵・余白の変更',24,36);
    p.font='16px sans-serif';p.fillText('左：丸のマスク　中央：角丸のマスク　右：起動画面の設定見本',24,64);
    function icon(img,x,y,rounded){p.save();p.beginPath();if(rounded)p.roundRect(x,y,220,220,55);else p.arc(x+110,y+110,110,0,2*Math.PI);p.clip();p.fillStyle='#FFFEFC';p.fillRect(x,y,220,220);p.drawImage(img,x-55,y-55,330,330);p.restore();}
    p.font='bold 18px sans-serif';p.fillText('変更前（通常アイコンを流用）',24,105);icon(old,24,126,false);icon(old,284,126,true);
    p.fillText('変更後（透明な前景＋余白）',24,400);icon(foreground,24,420,false);icon(foreground,284,420,true);
    p.fillStyle='#FFFEFC';p.fillRect(660,82,375,667);p.drawImage(launch,660+(375-180)/2,82+(667-180)/2,180,180);
    p.fillStyle='#332d2b';p.font='16px sans-serif';p.fillText('expo-splash-screen / #FFFEFC / 180px',640,58);
    p.fillText('実機の起動画面・ランチャーは再ビルド後に別途確認',24,711);
    return {foreground:png(foreground),preview:png(preview),metrics:{size,sourceBounds:{left,top,right,bottom},sourceRadius,scale,safeRadius,paintedRadius:radius,pixelsOutsideSafeCircle:outside,visiblePixels:visible}};
  }, {source:source.toString('base64'),previous:previous.toString('base64'),splash:splash.toString('base64')});
  assert.equal(result.metrics.pixelsOutsideSafeCircle,0);
  assert.ok(result.metrics.visiblePixels>0);
  await writeFile(new URL('../assets/adaptive-icon.png',import.meta.url),Buffer.from(result.foreground,'base64'));
  await writeFile(new URL('comparison.png',out),Buffer.from(result.preview,'base64'));
  await writeFile(new URL('manifest.json',out),JSON.stringify({source:'assets/remori/normal.webp',sourceSha256:createHash('sha256').update(source).digest('hex'),unchangedIconSha256:createHash('sha256').update(previous).digest('hex'),...result.metrics,method:'既存絵のPNG化・等比拡縮・透明余白だけ。描き直しなし。',nativeVerified:false},null,2)+'\n');
  console.log(JSON.stringify(result.metrics));
} finally { await browser.close(); }
