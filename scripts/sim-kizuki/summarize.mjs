import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

// 完了済みの記録だけを集計する。API・鍵・DBにはふれない。
const root=resolve(import.meta.dirname,'../..');
const dir=resolve(root,'docs/inner-design/sim-1030');
const ledger=JSON.parse(await readFile(resolve(dir,'usage.json'),'utf8'));
const sum=rows=>Number(rows.reduce((total,row)=>total+row.cost_usd,0).toFixed(6));
const rounds=[];
for(const round of [1,2,3]) {
  const run=JSON.parse(await readFile(resolve(dir,`round-${round}-full.json`),'utf8'));
  if(!run.finishedAt||run.failure)throw Error(`第${round}回が未完了`);
  const trips=run.participants.flatMap(person=>person.trips.map(trip=>({person:person.id,...trip})));
  const fresh=trips.filter(trip=>trip.reaction&&trip.insight);
  const carries=trips.filter(trip=>trip.plan?.carry);
  const finalHomes=run.participants.map(person=>person.trips.at(-1)?.home).filter(Boolean);
  rounds.push({round,costUsd:sum(ledger.filter(row=>row.round===round)),reservedUsd:sum(ledger.filter(row=>row.round===round&&row.estimated)),startedTrips:trips.length,boundTrips:trips.filter(trip=>trip.finish&&!trip.incomplete).length,
    recoveredFreshInsights:fresh.length,reactions:Object.fromEntries(['yes','partly','no'].map(value=>[value,fresh.filter(trip=>trip.reaction.reaction===value).length])),
    formats:Object.fromEntries(['finding','comparison','question','metaphor'].map(value=>[value,fresh.filter(trip=>(trip.insight.format??'metaphor')===value).length])),
    crossTripEvidence:fresh.filter(trip=>new Set(trip.insight.evidence?.map(item=>item.eventId)).size>=2).length,
    carries:carries.map(trip=>({person:trip.person,title:trip.title,question:trip.plan.carry.question,exactCount:trip.questionExactCount})),
    comparisons:finalHomes.flatMap(home=>home.comparisons??[]).length,confirmedConnections:finalHomes.flatMap(home=>home.connections??[]).filter(item=>item.confirmed).length,
    quoteLeakFlags:trips.filter(trip=>trip.bookQuoteLeak).length,notes:run.notes,
  });
}
const summary={totalUsd:sum(ledger),confirmedUsd:sum(ledger.filter(row=>!row.estimated)),reservedUsd:sum(ledger.filter(row=>row.estimated)),calls:ledger.length,qualityEvaluationValid:false,rounds,
  limitations:['全3回の試験DBで会話IDの順番が崩れていた。カード以降の品質評価・比較件数は参考値であり、改善の証明に使わない。order-audit.jsonを参照。','第1回studentのinsight/homeの一部は復元不能。recoveredFreshInsightsは残った結果だけ。','exactCountは原文一致。言い換え・重い話による見送りは各回の手作業の照合を参照。','bookQuoteLeakは従来の本文検査であり、すべての画面の引用安全性を証明しない。','carryは台本が経路試験として押した。本人が自然に持っていきたいと選んだ証拠ではない。']};
await writeFile(resolve(dir,'summary.json'),JSON.stringify(summary,null,2)+'\n');
// API結果そのままの表示も確認する。理想の架空の画面例とは別にする。
const third=JSON.parse(await readFile(resolve(dir,'round-3-full.json'),'utf8'));
const student=third.participants.find(person=>person.id==='student');
const last=student.trips.at(-1);
await writeFile(resolve(root,'mobile/review/1030_07/round-3-view.json'),JSON.stringify({source:'第3回・架空の学生・夕方の湖。試験DBの発言順に不備があるため品質評価は参考。API結果を編集せず表示。',home:last.home},null,2)+'\n');
console.log(JSON.stringify(summary,null,2));
