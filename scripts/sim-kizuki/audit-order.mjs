import { readFile, writeFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { database, loader, resultDir } from './runtime.mjs';

// API試験は行わない。既存の記録だけで順番を照合する。第4回は過去の監査結果を上書きしない。
const fourth = process.argv.includes('--round-4');
const results=[];
for(const round of fourth ? [4] : [1,2,3]) {
  const run=JSON.parse(await readFile(resolve(resultDir,`round-${round}-full.json`),'utf8'));
  const calls=await Promise.all((await readdir(resolve(resultDir,`round-${round}-calls`))).map(async file=>JSON.parse(await readFile(resolve(resultDir,`round-${round}-calls`,file),'utf8'))));
  for(const person of run.participants) {
    const db=database();
    Object.assign(db.tables,structuredClone(person.localTables));
    const original=db.tables.conversation_messages??[];
    const ids=original.map(row=>row.id);
    original.forEach((row,index)=>{row.id=index+1;});
    const load=loader({'server-only':{},'src/lib/server/clients.ts':{supabase:db}});
    const history=await load('src/lib/server/cooking/history.ts');
    const carry=await load('src/lib/server/cooking/carried.ts');
    const {exactSentence}=await load('src/lib/server/cooking/signals.ts');
    const {ownWords}=await load('src/lib/server/cooking/turn.ts');
    for(const trip of person.trips) {
      const memory=db.tables.memories?.find(row=>row.title===trip.title);
      if(!memory)continue;
      const ordered=await history.loadHistory(memory.id);
      const actualReply=trip.plan?.carry?carry.carriedReplies(ordered,trip.plan.carry):[];
      const call=calls.find(item=>item.label===`${person.id}/${trip.title}/記録カード`);
      const draft=call?.response.content.find(block=>block.type==='text')?.text;
      const oldAnswer=draft?JSON.parse(draft).carry_answer:null;
      const oldIds=original.flatMap((row,index)=>row.memory_id===memory.id?[ids[index]]:[]);
      results.push({round,person:person.id,trip:trip.title,
        chronologicalHistoryMatchesRecordedConversation:JSON.stringify(ordered)===JSON.stringify(trip.conversation),
        originalDbOrderingChangedConversation:oldIds.some((id,index)=>[...oldIds].sort((a,b)=>typeof a==='number'&&typeof b==='number'?a-b:String(a).localeCompare(String(b)))[index]!==id),
        questionAsked:trip.questionExactCount??null,actualReply,oldCardAnswer:oldAnswer,
        oldCardAnswerVerifiedAgainstRealReply:oldAnswer?.said?!!exactSentence(oldAnswer.said,ownWords(actualReply)):null,
      });
    }
  }
}
await writeFile(resolve(resultDir,fourth?'round-4-order-audit.json':'order-audit.json'),JSON.stringify({apiCalls:0,changesToPaidResults:false,results},null,2)+'\n');
console.log(JSON.stringify({trips:results.length,disordered:results.filter(row=>row.originalDbOrderingChangedConversation).length,restoredOrderMatches:results.filter(row=>row.chronologicalHistoryMatchesRecordedConversation).length,oldAnswersRejected:results.filter(row=>row.oldCardAnswerVerifiedAgainstRealReply===false).map(({round,person,trip})=>({round,person,trip}))},null,2));
