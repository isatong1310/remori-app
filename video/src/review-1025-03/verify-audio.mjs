// render.mjsのあとに実行。原音の検証用トーンが山場で鳴り、引用と結びでは止まることを測る。
import { URL,fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { readFile,writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const here=new URL('./',import.meta.url),root=new URL('../../',import.meta.url);
const manifest=JSON.parse(await readFile(new URL('manifest.json',here),'utf8'));
const sound=manifest.find(row=>row.key==='sound');
const source=fileURLToPath(new URL('out/1025-03/sound.mp4',root));
const rms=(at)=>{
  const pcm=execFileSync('ffmpeg',['-v','error','-ss',String(at),'-i',source,'-t','1','-vn','-ac','1','-ar','8000','-f','f32le','pipe:1']);
  let sum=0;for(let i=0;i<pcm.length;i+=4)sum+=pcm.readFloatLE(i)**2;
  assert.ok(pcm.length>0);return Math.sqrt(sum/(pcm.length/4));
};
const levels={opening:rms(1),peak:rms(sound.starts[3]/30+1),quote:rms(sound.starts[4]/30+1),ending:rms(sound.starts.at(-1)/30+4)};
assert.ok(levels.peak>0.01,JSON.stringify(levels));
for(const key of ['opening','quote','ending'])assert.ok(levels[key]<0.0001,`${key}: ${levels[key]}`);
const files=manifest.map(row=>({key:row.key,...JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','format=duration:stream=codec_type,width,height,nb_frames','-of','json',fileURLToPath(new URL(`out/1025-03/${row.key}.mp4`,root))],{encoding:'utf8'}))}));
await writeFile(new URL('audio-check.json',here),JSON.stringify({source:'同梱の無音動画に加えた検証用440Hz。実際の旅の録音ではない。',levels,files},null,2)+'\n');
