import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { SourceTextModule, SyntheticModule } from 'node:vm';
import ts from 'typescript';
import { z } from 'zod';
import * as layers from './memory-layers.ts';
import { loader } from '../../../../scripts/sim-kizuki/runtime.mjs';
const pure = loader({});
const evidence = await pure('src/lib/server/kizuki/evidence.ts');
const feedback = await pure('src/lib/server/kizuki/feedback.ts');
const replyCheck = await pure('src/lib/server/cooking/reply-check.ts');

// 外部AI・DB・鍵だけを置き換える。原本への読み書きや実ネットワークは使わない。
async function load(file, mocks = {}) {
  mocks = { './evidence': evidence, '../cooking/reply-check': replyCheck, '@/lib/server/kizuki/feedback': feedback, ...mocks };
  const code = await readFile(new URL(file, import.meta.url), 'utf8');
  const mod = new SourceTextModule(ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  await mod.link(async name => {
    const values = name.startsWith('node:') ? await import(name) : name === 'server-only' ? {} : name.endsWith('memory-layers') ? layers : name === 'zod' ? { z } : mocks[name];
    assert.ok(values, `差し替えていない境界: ${name}`);
    return new SyntheticModule(Object.keys(values), function () { for (const [k, v] of Object.entries(values)) this.setExport(k, v); });
  });
  await mod.evaluate();
  return mod.namespace;
}
const empty = () => ({ version: 3, revision: 'revision', sourceVersion: '', hypotheses: [] });
const trip = (i = 0) => ({ id: `trip-${String(i).padStart(3, '0')}`, title: `旅${String(i).padStart(3, '0')}`, date: `2026-${String(Math.floor(i / 28) + 1).padStart(2, '0')}-${String(i % 28 + 1).padStart(2, '0')}`, updatedAt: String(i).padStart(3, '0'),
  card: { summary: '風の音を聞いた。', best_moment: '', happening: '', expectation_gap: '', companions_side: '', notable: [], quotes: ['急がなくてよかった。'], mood: { word: '', temperature: null }, confirmed_self: null } });
const draft = (t = trip(), over = {}) => ({ text: '余白のある時間が好きなのかも', kind: 'tendency', continues: null, parentId: null, evidence: [{ memoryId: t.id, quote: t.card.quotes[0] }], ...over });
const accept = (note, drafts, trips = [trip()]) => layers.acceptHypotheses(note, { hypotheses: drafts }, trips, trips, text => `id-${text}`);
const pending = () => accept(empty(), [draft()]);

test('本人未確認・異なるラベルでも提案できる。AIのyes・訂正・最初最後の指定は無視する', () => {
  const note = accept(empty(), [draft(trip(), { state: 'yes', ownWords: 'AIが作った言葉', firstTripId: 'other' })]);
  assert.equal(note.hypotheses.length, 1);
  const h = note.hypotheses[0];
  assert.equal(h.state, 'unconfirmed'); assert.equal(h.ownWords, ''); assert.equal(h.firstTripId, trip().id);
  assert.deepEqual(layers.boundedNote(note), { tendencies: [], changes: [] });
});

test('根拠なし・他人/存在しないカード・捏造引用・一文の一部分・言い切りは採用しない', () => {
  for (const over of [ { evidence: [] }, { evidence: [{ memoryId: 'other-owner', quote: '急がなくてよかった。' }] },
    { evidence: [{ memoryId: trip().id, quote: '急がなくて' }] }, { text: '余白が好きだ。' },
    { evidence: [{ memoryId: trip().id, quote: '私はそう言っていない。' }] }, { text: '性格は内向的なタイプなのかも' },
    { evidence: [...draft().evidence, { memoryId: 'missing', quote: '急がなくてよかった。' }] } ]) {
    assert.equal(accept(empty(), [draft(trip(), over)]).hypotheses.length, 0);
  }
});

test('同義の傾向をまとめても本人の回答・言い直しは変わらず、旅順で最初最後を更新する', () => {
  const first = trip(0), last = trip(9), initial = accept(empty(), [draft(last)], [last]);
  const h = initial.hypotheses[0];
  const answered = layers.answerHypothesis(initial, h.id, 'partly', '誰かと一緒にのんびりしたかった。');
  const updated = accept(answered, [draft(first, { continues: h.id, text: '一人でいたいのかも' })], [last, first]);
  assert.equal(updated.hypotheses.length, 1);
  assert.equal(updated.hypotheses[0].state, 'partly');
  assert.equal(updated.hypotheses[0].ownWords, '誰かと一緒にのんびりしたかった。');
  assert.equal(updated.hypotheses[0].text, h.text);
  assert.equal(updated.hypotheses[0].firstTripId, first.id); assert.equal(updated.hypotheses[0].lastTripId, last.id);
  assert.equal(layers.boundedNote(updated).tendencies[0].text, '誰かと一緒にのんびりしたかった。');
});

test('ちょっと違うは本人の言い直しが必須。知らないID・再回答・長すぎる訂正は拒否する', () => {
  const note = pending(), id = note.hypotheses[0].id;
  for (const words of ['', '  ', 'あ'.repeat(301)]) assert.equal(layers.answerHypothesis(note, id, 'partly', words), null);
  assert.equal(layers.answerHypothesis(note, 'fake', 'yes', ''), null);
  const yes = layers.answerHypothesis(note, id, 'yes', '');
  assert.equal(yes.hypotheses[0].state, 'yes');
  assert.equal(layers.answerHypothesis(yes, id, 'no', ''), null);
});

test('違うは再提示しない。空白や句読点でごまかしても戻さず、AIへは否定した材料として渡す', () => {
  const note = pending(), id = note.hypotheses[0].id;
  const no = layers.answerHypothesis(note, id, 'no', '');
  for (const over of [{}, { text: '余白のある時間が好きなのかも。' }, { continues: id, text: '一人が好きなのかも' }]) {
    assert.deepEqual(accept(no, [draft(trip(), over)]).hypotheses, no.hypotheses);
  }
  assert.match(layers.hypothesisContext(no), /本人が違うと言ったこと・再提示禁止/);
  assert.deepEqual(layers.boundedNote(no), { tendencies: [], changes: [] });
  assert.equal(layers.validHypotheses(no, []).hypotheses.length, 1, '根拠が消えても否定履歴は忘れない');
});

test('逆向きと3旅以上見えない変化は新しい仮説にし、親の状態は変更しない', () => {
  const trips = Array.from({ length: 5 }, (_, i) => trip(i)), note = pending(), parent = note.hypotheses[0];
  for (const kind of ['absence', 'opposite']) {
    const next = accept(note, [draft(trips[4], { kind, parentId: parent.id, text: '前より予定を決めたいのかも' })], trips);
    assert.equal(next.hypotheses.length, 2);
    assert.equal(next.hypotheses[1].state, 'unconfirmed');
    assert.equal(next.hypotheses[1].firstTripId, trips[0].id);
    assert.equal(next.hypotheses[1].lastTripId, trips[4].id);
    assert.deepEqual(next.hypotheses[0], parent);
  }
  for (const over of [{ parentId: 'missing' }, { evidence: draft(trips[0]).evidence }]) {
    assert.equal(accept(note, [draft(trips[4], { kind: 'opposite', parentId: parent.id, text: '変わったのかも', ...over })], trips).hypotheses.length, 1);
  }
  assert.equal(accept(note, [draft(trips[1], { kind: 'absence', parentId: parent.id })], trips.slice(0, 2)).hypotheses.length, 1);
});

test('根拠の削除・引用の訂正後は未確認も確認済みも読めない', () => {
  const note = pending(), t = trip(); t.card.quotes = ['別の言葉。'];
  for (const stored of [note, layers.answerHypothesis(note, note.hypotheses[0].id, 'yes', '')]) {
    assert.equal(layers.validHypotheses(stored, []).hypotheses.length, 0);
    assert.equal(layers.validHypotheses(stored, [t]).hypotheses.length, 0);
  }
});

async function harness({ reply, fail = false, limit = false, missing = false } = {}) {
  const trips = [trip(0), trip(1)];
  const tables = { owner_notes: [], trip_cards: trips.map(t => ({ memory_id: t.id, card: t.card, updated_at: t.updatedAt, memories: { title: t.title, start_date: t.date, owner_id: 'owner', status: 'served' } })) };
  const queries = [], requests = [], usage = [];
  let beforeWrite, locked = false;
  const db = { from(table) {
    assert.ok(table in tables, `原本を読まない: ${table}`);
    const q = { table, action: 'read', filters: [], one: false };
    const chain = {
      select() { return chain; }, eq(k,v) { q.filters.push(row => k.split('.').reduce((a,b) => a?.[b], row) === v); return chain; },
      in(k,vs) { q.filters.push(row => vs.includes(k.split('.').reduce((a,b) => a?.[b], row))); return chain; },
      maybeSingle() { q.one = true; return chain; },
      insert(patch) { q.action = 'insert'; q.patch = patch; return chain; }, update(patch) { q.action = 'update'; q.patch = patch; return chain; },
      then(ok, bad) { return (async () => {
        queries.push(q);
        if (missing) return { data: null, error: { code: '42P01' } };
        if (q.action !== 'read') await beforeWrite?.(q);
        let rows = tables[table].filter(row => q.filters.every(fn => fn(row)));
        if (q.action === 'insert') {
          if (tables[table].some(r => r.owner_id === q.patch.owner_id)) return { data: null, error: { code: '23505' } };
          const row = structuredClone(q.patch); tables[table].push(row); rows = [row];
        } else if (q.action === 'update') rows.forEach(r => Object.assign(r, structuredClone(q.patch)));
        return { data: structuredClone(q.one ? rows[0] ?? null : rows), error: null };
      })().then(ok, bad); },
    };
    return chain;
  } };
  const service = await load('./hypothesis-note.ts', {
    '@anthropic-ai/sdk/helpers/zod': { zodOutputFormat: () => ({}) },
    '../clients': { supabase: db, MODELS: { ownerNote: 'test' }, anthropic: { messages: { parse: async input => {
      requests.push(input); if (fail) throw Error('通信失敗');
      return reply ? reply({ tables, service }) : { parsed_output: { hypotheses: [draft()] } };
    } } } },
    '../limits': { aiLimitReached: async () => limit }, '../usage': { logUsage: async (...args) => usage.push(args) },
    '../locks': { acquireLock: async () => { if (locked) return null; locked = true; return 'token'; }, releaseLock: async () => { locked = false; } },
    '../book-summary': { relatedBookText: async () => '本のまとめ' },
  });
  return { service, tables, requests, queries, usage, setBeforeWrite: fn => { beforeWrite = fn; } };
}

test('生成は同じ材料で1回。AI使用量を記録し、カードと原本を変更しない', async () => {
  const h = await harness(), copy = structuredClone(h.tables.trip_cards);
  await Promise.all([h.service.rebuildHypothesisNote('owner'), h.service.rebuildHypothesisNote('owner')]);
  await h.service.rebuildHypothesisNote('owner');
  assert.equal(h.requests.length, 1); assert.equal(h.usage[0][0], 'owner_note');
  assert.deepEqual(h.tables.trip_cards, copy);
  assert.ok(h.queries.filter(q => q.action !== 'read').every(q => q.table === 'owner_notes'));
});

test('本人以外は読めず答えられない。本人の答えだけが状態を変える', async () => {
  const h = await harness(); await h.service.rebuildHypothesisNote('owner');
  const id = h.tables.owner_notes[0].note.hypotheses[0].id;
  assert.equal(await h.service.loadHypothesisNote('other'), null);
  assert.equal(await h.service.reactToHypothesis('other', id, 'yes'), false);
  assert.equal(await h.service.reactToHypothesis('owner', id, 'partly', ''), false);
  assert.equal(await h.service.reactToHypothesis('owner', id, 'partly', '急ぐ必要がなかった。'), true);
  assert.equal(h.requests.length, 1, '回答ではAIを呼ばない');
  assert.equal(h.tables.owner_notes[0].note.hypotheses[0].ownWords, '急ぐ必要がなかった。');
});

test('AI生成中の否定と保存直前の同時回答を上書きしない', async () => {
  const h = await harness({ reply: async ({ tables, service }) => {
    if (tables.owner_notes.length) await service.reactToHypothesis('owner', tables.owner_notes[0].note.hypotheses[0].id, 'no');
    return { parsed_output: { hypotheses: [draft()] } };
  } });
  await h.service.rebuildHypothesisNote('owner');
  h.tables.trip_cards[1].updated_at = 'new';
  await h.service.rebuildHypothesisNote('owner');
  assert.equal(h.tables.owner_notes[0].note.hypotheses[0].state, 'no');
  const race = await harness(); await race.service.rebuildHypothesisNote('owner');
  let once = false;
  race.setBeforeWrite(() => {
    if (once) return; once = true;
    race.tables.owner_notes[0].updated_at = '2099-01-01';
    race.tables.owner_notes[0].note.hypotheses[0].state = 'no';
  });
  assert.equal(await race.service.reactToHypothesis('owner', race.tables.owner_notes[0].note.hypotheses[0].id, 'yes'), false);
  assert.equal(race.tables.owner_notes[0].note.hypotheses[0].state, 'no');
});

test('生成中の材料変更・不正出力・失敗・費用上限・未適用DBは仮説を確定しない', async () => {
  const changed = await harness({ reply: ({ tables }) => { tables.trip_cards.pop(); return { parsed_output: { hypotheses: [draft()] } }; } });
  assert.equal(await changed.service.rebuildHypothesisNote('owner'), null);
  assert.equal(changed.tables.owner_notes.length, 0);
  const invalid = await harness({ reply: () => ({ parsed_output: { hypotheses: [{ state: 'yes' }] } }) });
  assert.equal(await invalid.service.rebuildHypothesisNote('owner'), null);
  assert.equal(invalid.usage.length, 1);
  const limited = await harness({ limit: true }); assert.equal(await limited.service.rebuildHypothesisNote('owner'), null); assert.equal(limited.requests.length, 0);
  const missing = await harness({ missing: true }); await assert.rejects(missing.service.rebuildHypothesisNote('owner')); assert.equal(missing.requests.length, 0);
  const failed = await harness({ fail: true }); await assert.rejects(failed.service.rebuildHypothesisNote('owner')); assert.equal(failed.tables.owner_notes.length, 0); assert.equal(failed.usage.length, 1);
});

test('実際の回答APIはログイン・REMORI開錠・本人の言い直しを確認する', async () => {
  let opened = false, signed = true; const calls = [];
  const route = await load('../../../app/api/kizuki/route.ts', {
    '@/lib/server/api': { requireMemory: async () => null, parseBody: async (req,schema) => schema.safeParse(await req.json()), jsonError: (s,error) => Response.json({error},{status:s}) },
    '@/lib/server/auth': { currentUser: async () => signed ? { id: 'owner' } : null }, '@/lib/server/remori': { openedFromRemori: async () => opened },
    '@/lib/server/cooking/hypothesis-note': { reactToHypothesis: async (...args) => { calls.push(args); return true; } },
    '@/lib/server/kizuki/self': { reactToChange: async () => false, kizukiHome: async () => null }, '@/lib/server/kizuki/insight': { carryInsight: async () => false, makeInsight: async () => false },
    '@/lib/server/clients': { supabase: { from: () => assert.fail('反応のPOSTで入口のDB読取は不要') } },
    '@/lib/server/kizuki/baseline': { loadBaseline: async () => null, saveBaseline: async () => false }, '@/lib/server/kizuki/thread': { BaselineAnswers: z.object({}) },
    '@/lib/server/kizuki/talk': { pendingQuestion: async () => null },
  });
  const post = (body) => route.POST(new Request('https://example.invalid', { method:'POST', body:JSON.stringify(body) }));
  const body = { kind:'react', key:'note:id', reaction:'yes' };
  assert.equal((await post(body)).status,403); signed=false; assert.equal((await post(body)).status,401); assert.equal(calls.length,0);
  signed=true; opened=true;
  assert.equal((await post({...body,reaction:'partly'})).status,400);
  assert.equal((await post({...body,reaction:'partly',words:'誰かと一緒にいたかった。'})).status,200);
  assert.deepEqual(calls,[['owner','id','partly','誰かと一緒にいたかった。']]);
});

test('10/50/100旅：実際の発見・会話・たとえ話・いまのきみの入力に上限がある', async t => {
  const h = await harness(), measurements = [];
  const signals = await load('./signals.ts');
  const shapes = await load('../kizuki/shapes.ts', { '../cooking/signals': signals });
  const insight = await load('../kizuki/insight-rules.ts', { '../cooking/signals': signals, './shapes': shapes });
  for (const size of [10,50,100]) {
    const trips = Array.from({length:size},(_,i)=>trip(i));
    for (const t of trips) t.card = { ...t.card, summary:'海'.repeat(9000), notable:Array(100).fill('山'.repeat(1000)) };
    const note = { ...empty(), hypotheses: Array.from({length:size},(_,i)=>({ ...pending().hypotheses[0], id:`h${String(i).padStart(3,'0')}`, state: ['no','unconfirmed','yes'][i%3], text:'景色を楽しんだのかも', evidence:[{memoryId:trips[0].id,title:trips[0].title,date:trips[0].date,quote:trips[0].card.quotes[0]}] })) };
    const context = layers.hypothesisContext(note);
    assert.ok(context.length<=1800); assert.ok(layers.selectedHypotheses(note).length<=6);
    assert.ok(layers.selectedHypotheses(note).filter(h=>h.state==='unconfirmed').length<=2);
    const cards = h.service.discoveryCards(trips,note);
    const discovery = h.service.discoveryPrompt(cards,note,'本'.repeat(1200),trips);
    const past = await load('./layer-context.ts', {
      './hypothesis-note': { loadHypothesisNote: async () => note }, '../owners': { getSelfName: async () => null },
      './past': { DONE_STATUSES:['served'], pickNeighbor: rows => ({ trip:rows.at(-1),before:true }) },
      '../book-summary': { relatedBookText: async () => '本'.repeat(1200) },
      '../clients': { supabase: { from(table) {
        assert.ok(['memories','trip_cards'].includes(table));
        const chain = { select(){return chain;},eq(){return chain;},neq(){return chain;},in(){return chain;},maybeSingle(){return chain;},
          then(ok,bad){return Promise.resolve({data:table==='memories'?trips:{card:trips[0].card},error:null}).then(ok,bad);} };
        return chain;
      } } },
    });
    const conversation = await past.layeredPastText({id:'current',owner_id:'owner'},['旅000を思い出した。']);
    const events = trips.map(t=>({id:t.id,title:t.title,date:t.date,boundAt:t.updatedAt,together:'solo',axes:null,keepReason:'海を眺めた。',confirmedSelf:null,happening:'',heavy:false,bookWords:[]}));
    const material = shapes.materialLines({shape:'keep',aboutId:trips[0].id,previous:null,avoid:[]},events,{tendencies:[],noteChanges:[],found:[],memory:context});
    const talk = shapes.seedText({memoryVersion:2,material});
    const now = insight.insightMaterial(material,Array(size).fill({metaphor:'前のたとえ',trips:['前の旅'],reaction:'no'}));
    assert.ok(talk.length<=7000); assert.ok(now.length<=7000);
    measurements.push({trips:size,discoveryCharacters:discovery.length,discoveryUtf8Bytes:Buffer.byteLength(discovery),conversationCharacters:conversation.length,conversationUtf8Bytes:Buffer.byteLength(conversation),talkCharacters:talk.length,insightCharacters:now.length,noteCharacters:context.length,cards:cards.length});
  }
  for (const key of ['discoveryCharacters','talkCharacters','insightCharacters','noteCharacters']) assert.equal(new Set(measurements.map(m=>m[key])).size,1,key);
  assert.ok(Math.max(...measurements.map(m=>m.conversationCharacters))-Math.min(...measurements.map(m=>m.conversationCharacters))<=1);
  t.diagnostic(JSON.stringify(measurements));
  if (process.env.REMORI_WRITE_EVIDENCE==='1') await writeFile(new URL('../book-summary-evidence/1029_07.json',import.meta.url),JSON.stringify(measurements,null,2)+'\n');
});
