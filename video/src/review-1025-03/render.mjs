import console from 'node:console';
// video/で node --experimental-vm-modules src/review-1025-03/render.mjs
// 完全ローカル。3本を最後まで書き出し、場面・山場・結びをPNGにする。
import { URL, fileURLToPath } from 'node:url';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { buildVideoProps } from '../../plan.mjs';
import { fixtures } from './fixtures.mjs';
import { namespace } from './loader.mjs';
const root = new URL('../../', import.meta.url);
const out = new URL('out/1025-03/', root), review = new URL('src/review-1025-03/', root);
await mkdir(out, { recursive: true });
const turn = await namespace(new URL('../src/lib/server/cooking/turn.ts', root));
const visuals = await namespace(new URL('../src/lib/server/cooking/visuals.ts', root));
const schema = await namespace(new URL('src/schema.ts', root));
// 同梱の無音動画に検証用440Hzを付け、原音の区間を数値で検査する。
const sound = fileURLToPath(new URL('source-tone.mp4', out));
execFileSync('ffmpeg', ['-y','-i',fileURLToPath(new URL('public/sample/review-1015-01.mp4',root)),'-f','lavfi','-i','sine=frequency=440:duration=7','-c:v','copy','-c:a','aac','-shortest',sound], {stdio:'ignore'});
const serveUrl = await bundle({ entryPoint: fileURLToPath(new URL('src/index.ts', root)) });
const browserExecutable = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
const only = process.argv[2];
const manifest = only ? JSON.parse(await readFile(new URL('manifest.json',review),'utf8')).filter(row=>row.key!==only) : [];
for (const f of fixtures.filter(f=>!only || f.key===only)) {
  const media = [1,2,3].map(n => ({ id:`m${n}`,kind:f.video && n===3?'video':'photo',storage_path:f.video && n===3?sound:`sample/${n}.jpeg`,duration_sec:f.video && n===3?7:null }));
  const history = f.replies.slice(0,3).flatMap((text,i)=>[{role:'assistant',content:`[[photo:${i+1}]]どんな場面？`},{role:'user',content:text}]);
  history.push({role:'assistant',content:'残したい理由は？'},{role:'user',content:f.replies[3]});
  const input = { scenes:f.replies.slice(0,3).map((caption,i)=>({media:i+1,caption,beat:'moment'})),peak_media:3,touches:f.touches,quote:f.replies[2],keep_quote:f.replies[3] };
  const quote = turn.finishQuote(input.quote,turn.ownWords(f.replies));
  const words = turn.finishWords(input,quote,turn.ownWords(f.replies));
  const selected = turn.finishScenes(input,media,turn.photoReplies(history));
  // 旧構成相当（場面順を渡さない）も描画側の最後の検査で整うことを確認する。
  const parts = visuals.finishVisuals(input,media,history,f.replies);
  const plan = {...selected,...parts,...words,quote,title:f.title,talked_on:'2026-10-25',insight_label:f.label,insight_sentence:f.sentence,scenes:turn.withoutRepeats(selected.scenes,quote,words.keep_quote,new Set(parts.touches.map(t=>t.media_id)))};
  const props = await buildVideoProps({plan,media,memory:{start_date:'2026-10-10',end_date:'2026-10-11',place_name:'見本の旅'}},async path=>`data:${path.endsWith('.mp4')?'video/mp4':'image/jpeg'};base64,${(await readFile(path===sound?sound:new URL(`public/${path}`,root))).toString('base64')}`);
  const composition = await selectComposition({serveUrl,id:'Dish',inputProps:props,browserExecutable});
  await renderMedia({serveUrl,composition,inputProps:props,outputLocation:fileURLToPath(new URL(`${f.key}.mp4`,out)),codec:'h264',scale:0.5,concurrency:2,browserExecutable});
  const frames = schema.segmentFrames(props);
  const starts = frames.map((_,i)=>frames.slice(0,i).reduce((s,n)=>s+n-schema.TRANSITION_FRAMES,0));
  const shots = {scene:starts[1]+90,peak:starts[3]+70,ending:composition.durationInFrames-50};
  for(const [name,frame] of Object.entries(shots))await renderStill({serveUrl,composition,inputProps:props,frame,output:fileURLToPath(new URL(`${f.key}-${name}.png`,review)),scale:0.5,browserExecutable});
  manifest.push({key:f.key,plan,durationInFrames:composition.durationInFrames,fps:30,width:540,height:960,starts,shots,output:`video/out/1025-03/${f.key}.mp4`});
  console.log(`${f.key}: ${composition.durationInFrames} frames rendered`);
}
await writeFile(new URL('manifest.json',review),JSON.stringify(manifest,null,2)+'\n');
