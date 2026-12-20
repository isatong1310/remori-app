import test from 'node:test';
import assert from 'node:assert/strict';
import { database, loader } from './runtime.mjs';

// 本番の処理を読むが、DB・AI・認証はすべて手元。鍵を読む関数は呼ばない。
function harness() {
  const db=database();
  let opened=true, signedIn=true;
  const read=loader({
    'server-only':{},
    'src/lib/server/clients.ts':{supabase:db,anthropic:{messages:{parse:()=>{throw Error('AI禁止');}}},MODELS:{}},
    'src/lib/server/usage.ts':{logUsage:async()=>{}},
    'src/lib/server/limits.ts':{aiLimitReached:async()=>null},
    'src/lib/server/locks.ts':{acquireLock:async()=> 'test',releaseLock:async()=>{}},
    'src/lib/server/log.ts':{logError:()=>{}},
    'src/lib/server/owners.ts':{getSelfName:async()=>null},
    'src/lib/server/cooking/hypothesis-note.ts':{loadHypothesisNote:async()=>null,reactToHypothesis:async()=>false},
    'src/lib/server/book-summary.ts':{relatedBookText:async()=>''},
    'src/lib/server/auth.ts':{currentUser:async()=>signedIn?{id:'owner'}:null},
    'src/lib/server/remori.ts':{openedFromRemori:async()=>opened},
    'src/lib/server/api.ts':{jsonError:(status,error)=>Response.json({error},{status}),parseBody:async(r,schema)=>schema.safeParse(await r.json()),requireMemory:async()=>({id:'next'})},
  });
  const ready=read('src/lib/server/cooking/signals.ts');
  const load=async(file)=>{await ready;return read(file);};
  const insight={id:'insight-id',owner_id:'owner',created_at:'2026-10-01T00:00:00Z',updated_at:'2026-10-01T00:00:00Z',phase:'done',seed:{kind:'insight',aboutId:'first',shape:'plan'},outcome:{insight:{metaphor:'',meaning:'旅では、人と同じ速度で過ごしたいのかも。',change:'',trips:['海'],format:'finding',evidence:[]},offer:{sides:['予定を決める','その場で選ぶ'],question:'予定を決めるとその場で選ぶ、どちらを大事にしたい？',pairOrder:'same'},choice:null,question:null}};
  db.tables.kizuki_talks=[insight];
  return {db,load,insight,lock:()=>{opened=false;},logout:()=>{signedIn=false;}};
}

test('試験DBの会話IDは本番のidentity同様に増え、10件以上でも発言順と問い直後の答えを保つ',async()=>{
  const h=harness(),history=await h.load('src/lib/server/cooking/history.ts'),carry=await h.load('src/lib/server/cooking/carried.ts');
  const question={question:'景色と人、どちら？',sides:['景色','人']};
  const messages=Array.from({length:14},(_,i)=>({role:i%2?'assistant':'user',content:i===9?question.question:i===10?'どっちも':`発言${i}`}));
  for(const message of messages)await history.appendMessage('trip',message);
  assert.deepEqual(await history.loadHistory('trip'),messages);
  assert.deepEqual(carry.carriedReplies(await history.loadHistory('trip'),question),['どっちも']);
  assert.deepEqual(h.db.tables.conversation_messages.map(row=>row.id),Array.from({length:14},(_,i)=>i+1));
});

test('訂正と持っていく操作はoutcomeに共存し、他人の行を変えない',async()=>{
  const h=harness(),self=await h.load('src/lib/server/kizuki/self.ts'),insights=await h.load('src/lib/server/kizuki/insight.ts'),talk=await h.load('src/lib/server/kizuki/talk.ts');
  assert.equal(await self.reactToChange('stranger','insight:insight-id','yes'),false);
  assert.equal(await self.reactToChange('owner','insight:insight-id','partly','ひとりの時間だけではない','meaning'),true);
  assert.equal(await insights.carryInsight('owner','insight-id','keep','both'),true);
  assert.equal(h.insight.outcome.feedback.words,'ひとりの時間だけではない');
  assert.equal(h.insight.outcome.initialLeaning,'both');
  assert.equal((await talk.loadReactions('owner')).get('insight:insight-id'),'partly');
  assert.equal((await talk.loadCarried('owner')).length,1);
  assert.equal(await insights.carryInsight('owner','insight-id','keep'),false);
  assert.equal(await self.reactToChange('owner','insight:insight-id','no','場面が違う','scene'),true);
  assert.equal(h.insight.outcome.choice,'keep');
});

test('同時送信は更新時刻を照合し、訂正と問いを黙って上書きしない',async()=>{
  const h=harness(),self=await h.load('src/lib/server/kizuki/self.ts');
  const accepted=await Promise.all([self.reactToChange('owner','insight:insight-id','yes'),self.reactToChange('owner','insight:insight-id','no','違う')]);
  assert.equal(accepted.filter(Boolean).length,1);
});

test('問いのプレビューはNFCのしるしとログインを要求し、確保しない',async()=>{
  const h=harness(),insights=await h.load('src/lib/server/kizuki/insight.ts');
  await insights.carryInsight('owner','insight-id','keep','a');
  const route=await h.load('src/app/api/kizuki/route.ts');
  const req=new Request('http://localhost/api/kizuki');
  assert.equal((await (await route.GET(req)).json()).question,h.insight.outcome.question);
  assert.equal(h.db.tables.carried_questions[0].asked_memory_id,null);
  h.lock();h.db.queries.length=0;
  assert.equal((await route.GET(req)).status,403);assert.equal(h.db.queries.length,0);
  h.logout();assert.equal((await route.GET(req)).status,401);
});

test('1030_10：明示的な再確認もNFCと本人のログインが必要で、拒否時はDBを読まない',async()=>{
  const h=harness(),route=await h.load('src/app/api/kizuki/route.ts');
  const request=()=>new Request('http://localhost/api/kizuki',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'retry_insight'})});
  h.lock(); h.db.queries.length=0;
  assert.equal((await route.POST(request())).status,403);assert.equal(h.db.queries.length,0);
  h.logout();assert.equal((await route.POST(request())).status,401);assert.equal(h.db.queries.length,0);
});

test('問いは場面が出たあと一度。関係ない返事、重い話、結びたい合図を答えにしない',async()=>{
  const {load}=harness(),c=await load('src/lib/server/cooking/carried.ts');
  const carry={question:'予定を決めるとその場で選ぶ、どちらを大事にしたい？',sides:['予定を決める','その場で選ぶ']};
  const history=Array.from({length:4},(_,i)=>({role:'user',content:`港で歩いた${i}`}));
  assert.ok(c.carriedTurnGuide(history,carry).includes(carry.question));
  assert.deepEqual(c.carriedReplies(history,carry),[]);
  history.push({role:'assistant',content:`港で寄り道したんだね。${carry.question}`},{role:'user',content:'どっちも'},{role:'assistant',content:'残したい景色は？'},{role:'user',content:'夕焼け'});
  assert.deepEqual(c.carriedReplies(history,carry),['どっちも']);
  assert.match(c.carriedTurnGuide(history,carry),/もう聞いた/);
  assert.match(c.carriedTurnGuide([{role:'user',content:'病院の話'}],carry),/聞かない/);
  assert.equal(c.carriedTurnGuide([...history.slice(0,4),{role:'user',content:'【結ぶ】'}],carry),null);
});

test('根拠がない、他の旅、重い場面は図につながない。partly/noの糸を外す',async()=>{
  const {load}=harness(),{checkEvidence}=await load('src/lib/server/kizuki/evidence.ts'),{buildConnections}=await load('src/lib/server/kizuki/connections.ts');
  const events=[{id:'a',title:'海',heavy:false,moment:'並んで座った',bookWords:[]},{id:'b',title:'山',heavy:false,happening:'道を譲った',bookWords:[]}];
  const evidence=[{eventId:'a',source:'moment',scene:'隣に腰かけた場面'},{eventId:'b',source:'happening',scene:'相手を先に通した場面'}];
  assert.equal(checkEvidence(evidence,events),true);
  assert.equal(checkEvidence([{...evidence[0],eventId:'other'},evidence[1]],events),false);
  assert.equal(checkEvidence([{...evidence[0],source:'gap'},evidence[1]],events),false);
  for(const reaction of ['partly','no'])assert.deepEqual(buildConnections(events,[{id:'i',meaning:'同じ速度を選びたいのかも',evidence,reaction}]),[]);
  assert.equal(buildConnections(events,[{id:'i',meaning:'同じ速度を選びたいのかも',evidence,reaction:'yes'}])[0].confirmed,true);
  assert.deepEqual(buildConnections([{...events[0],heavy:true},events[1]],[{id:'i',meaning:'同じ速度を選びたいのかも',evidence,reaction:'yes'}]),[]);
});

test('前後比較は本の答えの引用ではなく選択肢を使い、不明を変化にしない',async()=>{
  const {load}=harness(),{compareAnswer}=await load('src/lib/server/kizuki/comparison.ts');
  const base={id:'q',question:'どちら？',sides:['景色','人'],eventTitle:'海',before:'a',after:'b'};
  assert.equal(compareAnswer(base).state,'changed');
  assert.equal(compareAnswer({...base,after:'a'}).state,'same');
  assert.equal(compareAnswer({...base,before:'unclear'}).state,'unclear');
  assert.deepEqual(compareAnswer(base).after,{title:'海',answer:'人'});
});

test('旅行中の短い謝り方と重い話を区別し、場面欄が空でも安全な要約を使える',async()=>{
  const {load}=harness(),{heavyStory}=await load('src/lib/server/kizuki/shapes.ts'),{evidenceMaterial,checkEvidence}=await load('src/lib/server/kizuki/evidence.ts');
  assert.equal(heavyStory('待たせてごめんね、と言ったら友だちが笑った'),false);
  assert.equal(heavyStory('待たせてごめん。病院のことがつらい'),true);
  assert.equal(heavyStory('ごめん。消えたい'),true);
  const events=[{id:'a',title:'湖',heavy:false,summary:'友だちの隣で湖を眺めた。',gap:'病院のことで不安',bookWords:[]}];
  assert.deepEqual(evidenceMaterial(events)[0].scenes,{summary:'友だちの隣で湖を眺めた。'});
  assert.equal(checkEvidence([{eventId:'a',source:'summary',scene:'湖畔で同じ景色を見た'}],events),true);
});

test('訂正を内部材料から落とさず、画面に出す根拠の引用検査は保つ',async()=>{
  const {load}=harness(),{feedbackMaterial}=await load('src/lib/server/kizuki/feedback.ts'),{evidenceProblems}=await load('src/lib/server/kizuki/evidence.ts');
  const words='自分から喫茶店を提案しただけ';
  assert.ok(feedbackMaterial({reaction:'partly',words,reason:'scene',at:'2026-10-30'}).includes(words));
  const problems=evidenceProblems([{eventId:'a',source:'moment',scene:words}],[{id:'a',title:'高原',heavy:false,moment:words,bookWords:[words]}]);
  assert.ok(problems.some(p=>p.includes('本の中の言葉と重なる')));
});

test('この旅で答えた問いを、別の待機中の問いに取り替えて表示しない',async()=>{
  const h=harness(),insights=await h.load('src/lib/server/kizuki/insight.ts'),talk=await h.load('src/lib/server/kizuki/talk.ts');
  await insights.carryInsight('owner','insight-id','keep','a');
  const first=h.db.tables.carried_questions[0];
  first.asked_memory_id='next';first.answered_at='2026-10-30';first.leaning='a';
  const second=structuredClone(h.insight);second.id='other';second.outcome.question='別の問い？';h.db.tables.kizuki_talks.push(second);
  h.db.tables.carried_questions.push({...structuredClone(first),id:'second',talk_id:'other',question:'別の問い？',asked_memory_id:null,answered_at:null});
  assert.equal(await talk.pendingQuestion('owner','next'),null);
  assert.equal((await talk.pendingQuestion('owner')).question,'別の問い？');
});
