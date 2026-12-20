import {readFile,writeFile,readdir} from 'node:fs/promises';
import {resultDir} from './runtime.mjs';
// 第2回のAPI拒否を記録して、残りの旅から続ける。拒否されたAPIは呼ばない。
const path=`${resultDir}/round-2-full.json`,run=JSON.parse(await readFile(path,'utf8'));
if(!run.failure?.includes('refusal'))throw Error('拒否で止まった回だけ');
const trip=run.participants.at(-1).trips.at(-1);
if(trip.completed||trip.finish)throw Error('終わった旅は変えない');
const files=(await readdir(`${resultDir}/round-2-calls`)).filter(n=>n.endsWith('.json')).sort((a,b)=>parseInt(a)-parseInt(b));
const last=JSON.parse(await readFile(`${resultDir}/round-2-calls/${files.at(-1)}`,'utf8'));
if(last.response.stop_reason!=='refusal')throw Error('最後の応答が拒否ではない');
trip.blockedResponse=last.response;trip.completed=true;trip.incomplete=true;
run.notes.push('solo/川沿いの町：7回目のREMORI応答をAPIがreasoning_extractionとして拒否。生応答と説明を残した。この旅は未完了。要求を再送・変更して回避せず、残りの旅へ進む。');
await writeFile(path,JSON.stringify(run,null,2)+'\n');
