import { writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { budgetClient, database, loader, resultDir } from './runtime.mjs';
import { travelers } from './travelers.mjs';
import { preflight } from './preflight.mjs';

const round = Number(process.argv[2]);
if (round !== 4) throw Error('第4回の1回だけ。第5回はしない');
const output = resolve(resultDir, `round-${round}-full.json`);
let prior = null;
try { prior = JSON.parse(await readFile(output, 'utf8')); if (!prior.failure || (prior.costUsd > 0 && !process.argv.includes('--resume'))) throw Error('同じ回の再実行は禁止。失敗した段階からだけ --resume で再開できる'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
await preflight();
// ファイルの排他作成で、新規の回を二重に始めない。中断時は記録を照合して手動再開する。
if (!prior) await writeFile(resolve(resultDir, 'round-4-started.json'), JSON.stringify({ at: new Date().toISOString(), maxUsd: 5 }), { flag: 'wx' });
const api = await budgetClient(round);
const run = prior?.costUsd ? prior : { round, startedAt: new Date().toISOString(), participants: [], limits: { maxUsd: 5, productionDb: false, key: 'ANTHROPIC_API_KEY' }, notes: ['写真は架空の写真メモ。動画の書き出し・実DB・配信は実行しない。', '本番のプロンプト/道具/検証を読み込み、DB・認証・ロックを手元の代替にする。', '無料の連番照合を実行前に通した。第4回の1回だけ。判定役を含め5ドル以内。'] };
if (run.failure) { (run.interruptions ??= []).push(run.failure); delete run.failure; }
const checkpoint = () => writeFile(output, JSON.stringify(run, null, 2) + '\n');
const textOf = response => response.content.filter(b => b.type === 'text').map(b => b.text).join('');
const model = { chat: 'claude-opus-5-5', tripCard: 'claude-haiku-5-5', ownerNote: 'claude-sonnet-5-5' };

try {
  for (const person of travelers) {
    const db = database();
    let personRun = run.participants.find(p => p.id === person.id);
    if (personRun?.completed) continue;
    const ownerId = personRun?.ownerId ?? randomUUID();
    if (!personRun) { personRun = { id: person.id, ownerId, persona: person.persona, trips: [] }; run.participants.push(personRun); }
    if (personRun.localTables) Object.assign(db.tables, personRun.localTables);
    personRun.localTables = db.tables;
    const errors = [];
    const load = loader({
      'server-only': {},
      'src/lib/server/clients.ts': { supabase: db, MODELS: model, MODEL: model.chat, anthropic: api.anthropic },
      'src/lib/server/usage.ts': { logUsage: async () => {} },
      'src/lib/server/locks.ts': { acquireLock: async () => 'local-lock', releaseLock: async () => {} },
      'src/lib/server/limits.ts': { aiLimitReached: async () => null, AI_LIMIT_MESSAGES: {} },
      'src/lib/server/log.ts': { logError: (...args) => errors.push(args.map(String)) },
      'src/lib/server/owners.ts': { getSelfName: async () => person.name },
      'src/lib/server/memories.ts': { MEMORY_COLUMNS: 'id', DONE_STATUSES: ['served', 'simmering'] },
      'src/lib/server/book-summary.ts': { relatedBookText: async () => '', ensureBookSummary: async () => false },
      'src/lib/server/cooking/hypothesis-note.ts': { loadHypothesisNote: async () => null, rebuildHypothesisNote: async () => null },
      'src/lib/server/auth.ts': { currentUser: async () => ({ id: ownerId }) },
      'src/lib/server/remori.ts': { openedFromRemori: async () => true },
      'src/lib/server/api.ts': { jsonError: (status, message) => Response.json({ error: message }, { status }), parseBody: async (r, schema) => schema.safeParse(await r.json()) },
      '@anthropic-ai/sdk': { default: class {} },
    });
    const persona = await load('src/lib/server/cooking/persona.ts');
    const turn = await load('src/lib/server/cooking/turn.ts');
    const { checkedReply } = await load('src/lib/server/cooking/reply-check.ts');
    const cookingTools = await load('src/lib/server/cooking/tools.ts');
    const historyLib = await load('src/lib/server/cooking/history.ts');
    const memory = await load('src/lib/server/cooking/memory-note.ts');
    const session = await load('src/lib/server/cooking/session-plan.ts');
    const talk = await load('src/lib/server/kizuki/talk.ts');
    const insights = await load('src/lib/server/kizuki/insight.ts');
    const self = await load('src/lib/server/kizuki/self.ts');
    const talkRoute = await load('src/app/api/talk/route.ts');
    const shapes = await load('src/lib/server/kizuki/shapes.ts');
    const carriedGuide = round > 1 ? await load('src/lib/server/cooking/carried.ts') : null;
    async function actor(trip, conversation, instruction = '最後のREMORIの発言に、本人として自然に1回だけ答える。発言だけを返す。') {
      api.setLabel(`${person.id}/${trip.title}/本人`);
      const visible = JSON.stringify(conversation, (key,value) => key === 'signature' || key === 'thinking' ? undefined : value);
      const pastTrips = person.trips.slice(0, person.trips.indexOf(trip)).map(t=>({title:t.title,facts:t.facts}));
      const format=round>=3?{format:{type:'json_schema',schema:{type:'object',properties:{reply:{type:'string'}},required:['reply'],additionalProperties:false}}}:{};
      const response = await api.call({ model: model.ownerNote, max_tokens: 1500, output_config: { effort: 'low',...format }, system: `架空の旅人の役。${person.persona}\n今回の旅：${trip.facts}\n自分が以前に行った旅：${JSON.stringify(pastTrips)}\n架空の設定以外の実在の人の体験を使わない。質問されていないことを一度に説明しない。モデルや運営の話はしない。${round>=3?'replyに本人の発言だけを書く。JSONで反応する指示のときも、そのJSONをreplyの文字列に入れる。内部メモ・XMLタグ・道具の呼び出し文字列は含めない。':''}`, messages: [{ role: 'user', content: `${visible}\n\n${instruction}` }] });
      if(response.stop_reason!=='end_turn')throw Error(`本人役の答えが未完了：${response.stop_reason}`);
      const text = round>=3?JSON.parse(textOf(response)).reply:textOf(response);
      if (!text.trim() || response.stop_reason !== 'end_turn') throw Error('本人役の答えが未完了。空の発言を送らず停止');
      if(round>=3&&/<(?:invoke|thinking|function_calls|tool_use)\b/i.test(text))throw Error('本人役に制御タグが混入。REMORIへ渡さず停止');
      return text;
    }
    tripsLoop: for (let index = 0; index < person.trips.length; index++) {
      const trip = person.trips[index];
      let tripRun = personRun.trips[index];
      if (tripRun?.completed) continue;
      const date = `2026-0${7 + index}-10`;
      const memoryRow = db.tables.memories?.find(m => m.title === trip.title) ?? { id: randomUUID(), owner_id: ownerId, title: trip.title, start_date: date, end_date: date, place_name: trip.place, companions: trip.companions, status: 'cooking', mode: 'short' };
      if (!db.tables.memories?.includes(memoryRow)) (db.tables.memories ??= []).push(memoryRow);
      const plan = tripRun?.plan ?? await session.sessionPlanFor(memoryRow);
      if (!tripRun) { tripRun = { title: trip.title, facts: trip.facts, plan, conversation: [], insight: null, talk: [], errors }; personRun.trips.push(tripRun); }
      await checkpoint();
      let user = historyLib.START_TEXT, finished = false;
      const conversation = tripRun.conversation;
      // 空の本人役応答で止まった場合は、その1往復だけを続ける。終了済みのAPIは呼び直さない。
      if (!tripRun.finish && conversation.length) {
        if (conversation.at(-1)?.role === 'user' && !conversation.at(-1).content) {
          conversation.pop();
          db.tables.conversation_messages = db.tables.conversation_messages.filter(m => !(m.memory_id === memoryRow.id && m.role === 'user' && !m.content));
        }
        if (conversation.at(-1)?.role !== 'assistant') throw Error('途中の発言を確認してから再開してください');
        user = await actor(trip, conversation);
      }
      for (let n = conversation.filter(m=>m.role==='user').length; !tripRun.finish && n < 12; n++) {
        const pending = historyLib.pendingToolUses(conversation);
        const input = { role: 'user', content: pending.length ? pending.map(b => ({ type: 'tool_result', tool_use_id: b.id, content: user })) : user };
        conversation.push(input); await historyLib.appendMessage(memoryRow.id, input);
        const guide = [turn.reflectionGuide(conversation, memory.userUtterances(conversation)), carriedGuide?.carriedTurnGuide(conversation, plan.carry)].filter(Boolean).join('\n');
        const sceneText = `# この旅の情報\n旅の名前：${trip.title}／${date}／${trip.place}／${trip.companions}\n# 写真メモ\n${trip.scenes.map((s, i) => `写真${i + 1}：${s}`).join('\n')}`;
        api.setLabel(`${person.id}/${trip.title}/振り返り${n + 1}`);
        const response = await checkedReply(note => api.call({ model: model.chat, max_tokens: 3000, output_config: { effort: 'medium' }, cache_control: { type: 'ephemeral' }, system: [{ type: 'text', text: persona.PERSONA }, { type: 'text', text: `${persona.MODE_GUIDE.short}\n${session.sessionPlanText(plan)}\n${sceneText}` }], tools: cookingTools.COOKING_TOOLS, messages: [...conversation, ...(guide ? [{ role: 'system', content: guide }] : []), ...(note ? [{role:'system', content:note}] : [])] }));
        if (response.stop_reason === 'refusal') {
          tripRun.blockedResponse=response;
          tripRun.completed=true;tripRun.incomplete=true;
          run.notes.push(`${person.id}/${trip.title}：APIが拒否したためこの旅を未完了で止めた。拒否の再送・回避は行わず、残りの旅へ進む。`);
          await checkpoint();continue tripsLoop;
        }
        if (response.stop_reason === 'max_tokens') throw Error(`振り返りの応答が未完了: ${response.stop_reason}`);
        const assistant = { role: 'assistant', content: response.content }; conversation.push(assistant); await historyLib.appendMessage(memoryRow.id, assistant);
        tripRun.conversation = conversation;
        const finish = response.content.find(b => b.type === 'tool_use' && b.name === 'finish_cooking');
        if (finish) {
          tripRun.finish = cookingTools.FinishCookingInput.parse(finish.input);
          tripRun.verifiedScenes = turn.finishScenes(tripRun.finish, trip.scenes.map((_,i)=>({id:`photo-${i+1}`,kind:'image'})), turn.photoReplies(conversation,trip.scenes),trip.scenes);
          tripRun.verifiedClosing = turn.finishWords(tripRun.finish, tripRun.finish.quote, memory.userUtterances(conversation));
          finished = true; break;
        }
        const proposed = response.content.find(b => b.type === 'tool_use' && b.name === 'propose_insight');
        if (proposed) {
          const draft = cookingTools.ProposeInsightInput.parse(proposed.input);
          const answer = await actor(trip, conversation, 'この仮説に合っているなら「合ってる」、一部違えば「ちょっと違うかも」、違えば「違うかな」を最初に書き、必要なら一言訂正。');
          const reaction = answer.startsWith('ちょっと') ? 'partly' : answer.startsWith('違う') ? 'no' : 'yes';
          (db.tables.insights ??= []).push({ memory_id: memoryRow.id, hypothesis: `${draft.label}｜${draft.sentence}`, reaction, user_words: reaction === 'yes' ? '' : answer, created_at: new Date().toISOString() });
          user = `【反応】${reaction === "yes" ? "合ってる！" : reaction === "partly" ? "ちょっと違うかも" : "違うかな"}\n${answer.replace(/^(?:合ってる|ちょっと違うかも|違うかな)[！!、。\s]*/, "")}`;
        } else user = await actor(trip, conversation);
        await checkpoint();
      }
      if (!finished && !tripRun.finish) throw Error('12回で結ぶまで到達しなかった');
      memoryRow.status = 'served';
      if (!db.tables.recipes?.some(r => r.memory_id === memoryRow.id)) (db.tables.recipes ??= []).push({ memory_id: memoryRow.id, created_at: date + 'T12:00:00.000Z' });
      api.setLabel(`${person.id}/${trip.title}/記録カード`);
      if (!tripRun.card) tripRun.card = await memory.buildTripCard(memoryRow);
      tripRun.carryVisit = memoryRow.session_plan?.carryVisit ?? null;
      api.setLabel(`${person.id}/${trip.title}/いまのきみ`);
      if (!tripRun.insightAttempted) { await insights.makeInsight(ownerId); tripRun.insightAttempted = true; }
      let home = await self.kizukiHome(ownerId);
      tripRun.insight = home.insight;
      if (home.insight?.aboutId === memoryRow.id && !tripRun.reaction) {
        const answer = await actor(trip, home.insight, '「いまのきみ」を読んだ反応をJSONで返す。{"reaction":"yes または partly または no","words":"どこが違うか／何に気づいたか、60字以内","reason":"scene または meaning または change または wording","initialLeaning":"問いの今の答え。a または b または both または neither または unclear"}。決めつけや場面の読み違いには同意しない。');
        const reaction = JSON.parse(answer.replace(/^```json\s*|\s*```$/g, ''));
        tripRun.reaction = reaction;
        await self.reactToChange(ownerId, `insight:${home.insight.id}`, reaction.reaction, reaction.words, reaction.reason);
        await insights.carryInsight(ownerId, home.insight.id, 'keep', reaction.initialLeaning);
      }
      // 各人の3つめの旅では、本番のたとえ話APIを最後まで動かす。1・2つめの問いは「いまのきみ」から持っていく。
      if (index === 2) {
        async function post(body) {
          api.setLabel(`${person.id}/たとえ話`);
          const response = await talkRoute.POST(new Request('http://localhost/api/talk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
          const text = await response.text();
          if (!response.ok) throw Error(`たとえ話 ${response.status}: ${text}`);
          return text.trim().split('\n').filter(Boolean).map(s => JSON.parse(s));
        }
        const [start] = await post({ kind: 'start' });
        if (start.phase === 'invite') { const events = await post({ kind: 'accept', talkId: start.talkId }); tripRun.talk.push(...events); }
        for (let n = 0; n < 9; n++) {
          const current = await talk.loadTalk(ownerId, start.talkId);
          if (current.state.offer) { await post({ kind: 'carry', talkId: start.talkId, choice: 'keep' }); break; }
          if (current.phase === 'done') break;
          const reply = await actor(trip, talk.talkItems(current));
          tripRun.talk.push({ me: reply }, ...await post({ kind: 'message', talkId: start.talkId, text: reply, clientId: randomUUID() }));
          await checkpoint();
        }
        tripRun.talkRecord = await talk.loadTalk(ownerId, start.talkId);
      }
      home = await self.kizukiHome(ownerId);
      tripRun.home = home;
      tripRun.carried = await talk.loadCarried(ownerId);
      const awaitEvents = await talk.loadEvents(ownerId);
      // 文字一致の回数に加え、全文を3視点のレビューで確認する。言い換えの聞き直しは人のレビュー対象。
      tripRun.questionExactCount = plan.carry ? tripRun.conversation.filter(m => m.role === 'assistant' && textOf({ content: m.content }).includes(plan.carry.question)).length : null;
      tripRun.bookQuoteLeak = !!home.insight && [home.insight.metaphor, home.insight.meaning, home.insight.change].some(s => s && shapes.containsBookWords(s, awaitEvents));
      tripRun.completed = true;
      await checkpoint();
    }
    personRun.queries = db.queries;
    personRun.completed = true;
  }
  run.finishedAt = new Date().toISOString();
} catch (error) { run.failure = String(error); throw error; }
finally {
  run.costUsd = Number(api.ledger.filter(r => r.round === round).reduce((s, r) => s + r.cost_usd, 0).toFixed(6));
  run.totalUsd = Number(api.total().toFixed(6));
  await checkpoint();
}
