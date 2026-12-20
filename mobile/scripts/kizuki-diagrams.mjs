import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../review/1030_07/', import.meta.url));
await mkdir(out, { recursive: true });
const colors = { red: '#c91e28', ink: '#332d2b', muted: '#685d58', white: '#ffffff' };
const points = [[150,120],[235,75],[235,180],[140,235],[60,180],[60,75]];
const names = ['港の朝','雨の高原','夕方の湖','町の散歩','島の午後','冬の駅'];
function drawing(kind, count) {
  const nodes = points.slice(0,count).map(([x,y],i) => kind === 1 ? [48+i*40,100+(i%2)*75] : kind === 2 ? [150+Math.cos(i*Math.PI/3)*85,145+Math.sin(i*Math.PI/3)*85] : [x,y]);
  let svg = '';
  if (kind === 2) for (let n=1;n<=Math.ceil(count/2);n++) svg += `<circle cx="150" cy="145" r="${n*31}" fill="none" stroke="${colors.muted}" stroke-opacity=".18"/>`;
  if (kind === 1) svg += `<path d="M22 100 H278 M22 175 H278" stroke="${colors.muted}" stroke-opacity=".2" fill="none"/>`;
  for (let i=1;i<count;i++) {
    const [x,y]=nodes[i], [px,py]=nodes[kind === 0 ? i===4?1:0 : i-1];
    svg += `<path d="M${px},${py} Q${(px+x)/2-15},${(py+y)/2+15} ${x},${y}" stroke="${colors.red}" stroke-width="2" fill="none" ${i%3===2?'stroke-dasharray="4 5"':''}/>`;
  }
  nodes.forEach(([x,y],i)=>{ svg += `<circle cx="${x}" cy="${y}" r="19" fill="white" stroke="${colors.red}" stroke-width="2"/><text x="${x}" y="${y+5}" text-anchor="middle" font-size="14" fill="${colors.ink}">${i+1}</text><text x="${x}" y="${y+37}" text-anchor="middle" font-size="12" fill="${colors.ink}">${names[i]}</text>`; });
  return `<svg viewBox="0 0 300 300" width="300" height="300" role="img">${svg}</svg>`;
}
const candidates = [
  ['結び目が広がる網','旅の結び目から、共通する気づきへ糸が広がる。場所に良し悪しの意味を持たせない。'],
  ['並行する糸','複数の糸に旅を交互に置く。時系列は読みやすいが、話の種類が上下の区分に見えやすい。'],
  ['輪が増える形','輪の周りに旅を増やす。まとまりはあるが、中心が特別に大切な旅に見えやすい。'],
];
const browser = await chromium.launch({headless:true,channel:'chrome'});
try {
  for (const [kind,[title,reason]] of candidates.entries()) {
    const page = await browser.newPage({viewport:{width:1060,height:535},deviceScaleFactor:1});
    await page.setContent(`<html lang="ja"><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;padding:32px;background:white;color:${colors.ink};font-family:'Yu Gothic',sans-serif}h1{font-size:24px;margin:0 0 8px}p{font-size:14px;margin:0 0 24px;line-height:1.8}.row{display:flex;gap:24px}.panel{width:316px;text-align:center}.count{font-size:16px;color:${colors.muted}}footer{margin-top:10px;font-size:12px;color:${colors.muted}}</style><h1>${String.fromCharCode(65+kind)} · ${title}</h1><p>${reason}</p><div class="row">${[1,3,6].map(n=>`<div class="panel"><div class="count">${n}つの旅</div>${drawing(kind,n)}</div>`).join('')}</div><footer>図の候補・架空の旅。赤い実線＝確かめたつながり／点線＝まだ仮説。位置や高さは評価を表しません。</footer></html>`);
    await page.screenshot({path:`${out}/candidate-${'abc'[kind]}.png`});
    await page.close();
  }
  await writeFile(`${out}/diagram-choice.md`, '# 図の候補と選択\n\nA「結び目が広がる網」を選ぶ。旅の位置を増える順の固定配置にし、気づきの根拠になった旅だけを糸でつなげられる。上下の評価・中心の優劣・決まった終点を持たせず、選んだ結び目の根拠を図の下で読める。\n\nBは時系列を追いやすいが、二列が性格の分類や評価軸に見えやすい。Cは丸くまとまるが、中心を特別扱いして見せてしまい、旅が増えると輪が混む。B・Cは候補画像だけ。\n\n1・3・6旅の比較はcandidate-a/b/c.png。これは候補図で、完成画面の証拠画像は別に撮影する。色は既存の白・赤・墨・補助文字色だけ。\n');
} finally { await browser.close(); }
