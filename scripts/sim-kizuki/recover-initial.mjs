import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { travelers } from './travelers.mjs';

// 初回の試験DBのmessages初期値不足からの一度だけの復旧。APIは呼ばない。
const file = new URL('../../docs/inner-design/sim-1030/round-1-full.json', import.meta.url);
const run = JSON.parse(await readFile(file, 'utf8'));
for (const p of run.participants) {
  const ownerId = p.ownerId ?? randomUUID();
  const tables = { memories: [], recipes: [], trip_cards: [], conversation_messages: [], insights: [], kizuki_talks: [], kizuki_reactions: [], carried_questions: [] };
  p.ownerId = ownerId;
  p.trips.forEach((t,i)=> {
    const fixture = travelers.find(f=>f.id===p.id).trips[i];
    const id = p.localTables?.memories?.find(m=>m.title===t.title)?.id ?? randomUUID();
    const date = `2026-0${7+i}-10`;
    tables.memories.push({ id, owner_id: ownerId, title:t.title, start_date:date,end_date:date,place_name:fixture.place,companions:fixture.companions,status:'served',mode:'short',session_plan:t.plan });
    tables.recipes.push({memory_id:id,created_at:date+'T12:00:00.000Z'});
    tables.trip_cards.push({memory_id:id,card:t.card});
    t.conversation.forEach((m,n)=>tables.conversation_messages.push({...m,id:n,memory_id:id}));
    t.insightAttempted=true;
    t.completed=i<2;
    for(const r of t.carried ?? []) {
      const {kizuki_talks,...row}=r;
      delete row.memories;
      const found=tables.carried_questions.findIndex(x=>x.id===row.id);
      if(found>=0) tables.carried_questions[found]=row; else tables.carried_questions.push(row);
      if(!tables.kizuki_talks.some(x=>x.id===kizuki_talks.id)) tables.kizuki_talks.push(kizuki_talks);
    }
    if(t.reaction && t.insight) tables.kizuki_reactions.push({owner_id:ownerId,key:`insight:${t.insight.id}`,reaction:t.reaction.reaction});
  });
  tables.kizuki_talks.push(...(p.localTables?.kizuki_talks ?? []));
  p.localTables=tables;
}
run.failure='試験DBの初期値・復旧処理を補正。終了済みの振り返りを再呼び出しせず再開する';
run.notes.push('最初の旅人のたとえ話開始時に試験DBのmessages初期値不足で停止。復旧処理にも不足があり、最初の旅人のhome結果・いまのきみのJSONが失われた（振り返り・カード・本人の反応・台本は残存）。その部分は合格判定しない。APIを繰り返さず残りから再開。以後はDB状態とAPI要求・応答も全文記録する。最初の旅人のたとえ話の材料は不完全だったため参考扱い。');
await writeFile(file,JSON.stringify(run,null,2)+'\n');
