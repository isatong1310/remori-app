import { readFile, writeFile } from 'node:fs/promises';
import { resultDir, loader } from './runtime.mjs';
const load=loader({'server-only':{}});
const {stripMetaLines}=await load('src/lib/server/cooking/signals.ts');
const {replyHasInternalInstruction}=await load('src/lib/server/cooking/reply-check.ts');
const rows=[];
for(const round of [3,4]) {
  const run=JSON.parse(await readFile(`${resultDir}/round-${round}-full.json`,'utf8'));
  const trips=run.participants.flatMap(p=>p.trips.map(t=>({person:p.id,...t})));
  const textOf=m=>typeof m.content==='string'?m.content:m.content.filter(b=>b.type==='text').map(b=>b.text).join('\n');
  const anomalies=[];
  for(const trip of trips) for(const [index,message] of trip.conversation.entries()) {
    if(message.role!=='assistant')continue;
    const text=textOf(message);
    const originalEnglish=/Pick now for keep reason\.|^ret$|^m$/m.test(text);
    const shown=stripMetaLines(text);
    const content=typeof message.content==='string'?[{type:'text',text:message.content}]:message.content;
    if(replyHasInternalInstruction({content}))anomalies.push({person:trip.person,trip:trip.title,index,originalEnglish,englishAfterExistingFilter:/Pick now for keep reason\.|^ret$|^m$/m.test(shown),blockedByFinalGuard:true});
  }
  rows.push({round,trips:trips.length,completed:trips.filter(t=>!t.incomplete).length,newInsights:trips.filter(t=>t.reaction).length,yes:trips.filter(t=>t.reaction?.reaction==='yes').length,partly:trips.filter(t=>t.reaction?.reaction==='partly').length,failed:trips.filter(t=>t.home?.insightFailed).map(t=>`${t.person}/${t.title}`),emptyEffectiveQuestion:trips.filter(t=>t.card&&t.card.effective_question==='').map(t=>`${t.person}/${t.title}`),anomalies,carry:trips.filter(t=>t.plan?.carry).map(t=>({person:t.person,trip:t.title,question:t.plan.carry.question,asked:t.questionExactCount??0,visit:t.carryVisit??null})),finalGraph:run.participants.map(p=>({person:p.id,trips:p.trips.at(-1).home?.thread?.length??0,links:p.trips.at(-1).home?.connections?.length??0}))});
}
const ledger=JSON.parse(await readFile(`${resultDir}/round-4-usage.json`,'utf8'));
const report={apiCalls:0,keyRead:false,productionDb:false,costUsd:Number(ledger.reduce((s,r)=>s+r.cost_usd,0).toFixed(6)),calls:ledger.length,rounds:rows};
await writeFile(`${resultDir}/round-4-comparison.json`,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
