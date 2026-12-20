import test from 'node:test';
import assert from 'node:assert/strict';
import { loader, database } from '../../../scripts/sim-kizuki/runtime.mjs';

function fixture() {
  const db = database(), files = new Map();
  db.tables.memories = [{ id: 'past', owner_id: 'owner', status: 'served', title: '誕生日' }, { id: 'other', owner_id: 'other', status: 'served' }];
  db.tables.revisits = [{ id: 'answer', memory_id: 'past', answer: '前は苦手だった。\n今は少し好き。', created_at: '2026-11-01T03:00:00Z' }, { id: 'secret', memory_id: 'other', answer: '他人の答え', created_at: '2026-11-02T03:00:00Z' }];
  db.storage = { from: () => ({
    async upload(path, blob) { if (files.has(path)) return { error: { statusCode: '409', message: 'exists' } }; files.set(path, blob); return { error: null }; },
    async download(path) { return { data: files.get(path), error: null }; },
  }) };
  return { db, files };
}

test('回答の原文・日時を1つ渡し、別の会話・別の持ち主には再使用しない', async () => {
  const { db } = fixture();
  const load = loader({ 'server-only': {}, 'src/lib/server/clients.ts': { supabase: db } });
  const { claimRevisit } = await load('src/lib/server/cooking/revisit.ts');
  const memory = { id: 'next', owner_id: 'owner' };
  const [one, two] = await Promise.all([claimRevisit(memory), claimRevisit({ ...memory, id: 'parallel' })]);
  assert.equal([one, two].filter(Boolean).length, 1);
  const winner = one ? memory : { ...memory, id: 'parallel' };
  assert.equal((one ?? two).answer, db.tables.revisits[0].answer);
  assert.equal((one ?? two).created_at, db.tables.revisits[0].created_at);
  assert.deepEqual(await claimRevisit(winner), one ?? two, '保存前の中断は同じ会話で回復する');
  assert.equal(await claimRevisit({ ...memory, id: 'later' }), null);
  assert.equal(db.queries.some(q => q.action !== 'read'), false, '本人の記録を書き換えない');
});

test('長すぎる古い答えを、要約や切り詰めで渡さない', async () => {
  const { db } = fixture();
  db.tables.revisits[0].answer = 'あ'.repeat(501);
  const load = loader({ 'server-only': {}, 'src/lib/server/clients.ts': { supabase: db } });
  assert.equal(await (await load('src/lib/server/cooking/revisit.ts')).claimRevisit({ id: 'next', owner_id: 'owner' }), null);
});

test('答えは保存後の返信切断・同時再送でも1件だけ残り、次の思い出へ1度だけ渡す', async () => {
  const { db, files } = fixture();
  db.tables.revisits = [];
  const load = loader({ 'server-only': {}, 'src/lib/server/clients.ts': { supabase: db }, 'src/lib/server/api.ts': {
    requireMemory: async () => db.tables.memories[0],
    parseBody: async (req, schema) => schema.safeParse(await req.json()),
    jsonError: (status, error) => Response.json({ error }, { status }),
  } });
  const route = await load('src/app/api/p/[pageId]/revisit/route.ts');
  const { claimRevisit } = await load('src/lib/server/cooking/revisit.ts');
  const post = body => route.POST(new Request('http://localhost/api/p/page/revisit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), { params: Promise.resolve({ pageId: 'page' }) });
  const packet = { answer: ' 今も、波の音を思い出す。 ', requestId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' };
  const first = await post(packet);
  assert.equal(first.status, 200);
  const saved = (await first.json()).revisit;
  // サーバーでは保存済みだが、この返信だけ端末に届かなかった。
  const retries = await Promise.all([post(packet), post(packet)]);
  for (const retry of retries) {
    assert.equal(retry.status, 200);
    assert.deepEqual((await retry.json()).revisit, saved, '原文・回答日を最初の回答のまま返す');
  }
  assert.equal(db.tables.revisits.length, 1);
  assert.equal(saved.answer, packet.answer.trim());
  const carried = await claimRevisit({ id: 'next', owner_id: 'owner' });
  assert.equal(carried.answer, saved.answer);
  assert.equal(carried.created_at, saved.created_at);
  assert.deepEqual(await claimRevisit({ id: 'next', owner_id: 'owner' }), carried, '同じ会話の再開では取り戻せる');
  assert.equal(await claimRevisit({ id: 'later', owner_id: 'owner' }), null, '返信切断が別の会話へ同じ答えを二度渡す原因にならない');
  assert.equal(files.size, 1, '使用済みの印も1つだけ');

  assert.equal((await post({ ...packet, answer: '別の答え' })).status, 409, '同じ送信IDで本文をすり替えない');
  assert.equal(db.tables.revisits[0].answer, saved.answer);
  assert.equal((await post({ ...packet, requestId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' })).status, 200);
  assert.equal(db.tables.revisits.length, 2, '別の日に同じことを感じて答え直す余地は残す');
  const later = await claimRevisit({ id: 'later', owner_id: 'owner' });
  assert.equal(later.answer, saved.answer);
  assert.notEqual(later.id, carried.id);
  assert.equal(files.size, 2);
});

test('答えの再送でも本人の解錠と状態を確認し、旧アプリの送信を受け付ける', async () => {
  const { db } = fixture();
  db.tables.revisits = [];
  let authorized = true;
  const load = loader({ 'server-only': {}, 'src/lib/server/clients.ts': { supabase: db }, 'src/lib/server/api.ts': {
    requireMemory: async () => authorized ? db.tables.memories[0] : new Response(null, { status: 403 }),
    parseBody: async (req, schema) => schema.safeParse(await req.json()),
    jsonError: (status, error) => Response.json({ error }, { status }),
  } });
  const route = await load('src/app/api/p/[pageId]/revisit/route.ts');
  const post = body => route.POST(new Request('http://localhost/api/p/page/revisit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), { params: Promise.resolve({ pageId: 'page' }) });
  const packet = { answer: '今も大切', requestId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' };
  assert.equal((await post(packet)).status, 200);
  authorized = false;
  assert.equal((await post(packet)).status, 403);
  authorized = true;
  db.tables.memories[0].status = 'cooking';
  assert.equal((await post(packet)).status, 409);
  db.tables.memories[0].status = 'served';
  assert.equal((await post({ ...packet, requestId: 'not-a-uuid' })).status, 400);
  assert.equal(db.tables.revisits.length, 1);
  assert.equal((await post({ answer: '旧アプリからの答え' })).status, 200);
  assert.equal(db.tables.revisits.length, 2);
});

test('実際の台本の保存と再読込でも回答原文・回答日時を渡し、次の会話では使わない', async () => {
  const { db } = fixture();
  const current = {id:'next',owner_id:'owner',status:'cooking',start_date:'2026-11-02',end_date:'2026-11-02',companions:'family',place_name:'家'};
  db.tables.memories.push(current);
  db.tables.trip_cards=[];
  const load=loader({'server-only':{},'src/lib/server/clients.ts':{supabase:db},'src/lib/server/storage.ts':{mediaStorage:db.storage},
    'src/lib/server/cooking/hypothesis-note.ts':{loadHypothesisNote:async()=>null},
    'src/lib/server/kizuki/talk.ts':{claimCarriedQuestion:async()=>null},'src/lib/server/log.ts':{logError:()=>{}},
  });
  const {sessionPlanFor,buildSessionPlan,sessionPlanText}=await load('src/lib/server/cooking/session-plan.ts');
  const plan=await sessionPlanFor(current);
  assert.equal(plan.connection.key,'revisit_callback');assert.equal(plan.connection.revisit_id,'answer');
  const text=sessionPlanText(plan);
  assert.ok(text.includes(JSON.stringify(db.tables.revisits[0].answer)));assert.ok(text.includes("2026年11月1日に本人が答えた言葉"));
  assert.deepEqual(await sessionPlanFor(current),plan);
  assert.notEqual((await buildSessionPlan({...current,id:'later'})).connection?.key,'revisit_callback');
});

test('はじめる前の入口：本人の解錠・未回答・結ぶ前だけ。読むだけでAIは呼ばない',async()=>{
  for(const [opened,before,finished,expected] of [[false,null,0,403],[true,null,0,true],[true,{},0,false],[true,null,1,false]]){
    const db=database();db.tables.memories=finished?[{id:'done',owner_id:'owner',status:'simmering'}]:[];
    const never=()=>assert.fail('入口の確認でAIや書き込みは使わない');
    const load=loader({'server-only':{},'src/lib/server/clients.ts':{supabase:db},
      'src/lib/server/auth.ts':{currentUser:async()=>({id:'owner'})},'src/lib/server/remori.ts':{openedFromRemori:async()=>opened},
      'src/lib/server/api.ts':{requireMemory:never,parseBody:never,jsonError:(status,error)=>Response.json({error},{status})},
      'src/lib/server/cooking/hypothesis-note.ts':{reactToHypothesis:never},'src/lib/server/kizuki/self.ts':{kizukiHome:never,reactToChange:never},
      'src/lib/server/kizuki/insight.ts':{carryInsight:never,makeInsight:never},'src/lib/server/kizuki/baseline.ts':{loadBaseline:async()=>before,saveBaseline:never},
      'src/lib/server/kizuki/talk.ts':{pendingQuestion:never},
    });
    const response=await (await load('src/app/api/kizuki/route.ts')).GET(new Request('http://localhost/api/kizuki?baseline=1'));
    if(expected===403)assert.equal(response.status,403);else assert.deepEqual(await response.json(),{eligible:expected});
    assert.ok(db.queries.every(q=>q.action==='read'));
  }
});

async function retryFixture({ active = false, count = 0, status = 'simmering', authorized = true, recipe = true } = {}) {
  const jobs = [{ id: 'failed', status: 'failed' }], inserts = [], held = new Set();
  const db = { from(table) {
    let action, filters = {}, sort, counting = false, value;
    const q = { select(_s, options) { counting = !!options?.count; return q; }, eq(k, v) { filters[k] = v; return q; }, neq() { return q; }, gte() { return q; }, in(k, v) { filters[k] = v; return q; }, order(_k, v) { sort = v; return q; }, limit() { return q; }, maybeSingle() { return q; }, insert(v) { action = 'insert'; value = v; return q; }, then(yes, no) {
      if (action === 'insert') { inserts.push(value); jobs.push(value); }
      const data = table === 'recipes' ? { plan: recipe ? { scenes: ['そのまま'] } : null } : Array.isArray(filters.status) ? active || jobs.length > 1 ? [{ id: 'pending' }] : [] : sort?.ascending ? { id: 'original' } : jobs.at(-1);
      return Promise.resolve({ data, count: counting ? count : null, error: null }).then(yes, no);
    } }; return q;
  } };
  const api = {
    requireMemory: async () => authorized ? { id: 'memory', owner_id: 'owner', status } : new Response(null, { status: 403 }),
    parseBody: async (req, schema) => schema.safeParse(await req.json()),
    jsonError: (status, error, errorCode) => Response.json({ error, errorCode }, { status }),
  };
  const load = loader({ 'src/lib/server/clients.ts': { supabase: db }, 'src/lib/server/api.ts': api, 'src/lib/server/locks.ts': {
    acquireLock: async name => { if (held.has(name)) return null; held.add(name); return 'held'; }, releaseLock: async name => { held.delete(name); },
  } });
  const route = await load('src/app/api/p/[pageId]/retry-video/route.ts');
  return { inserts, call: () => route.POST(new Request('http://localhost', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } }), { params: Promise.resolve({ pageId: 'page' }) }) };
}

test('動画の再注文：連打・待機中は1件、24時間3回上限、所有権・状態・構成を確認する', async () => {
  const f = await retryFixture();
  const responses = await Promise.all([f.call(), f.call()]);
  assert.equal(f.inserts.length, 1);
  assert.equal(f.inserts[0].status, 'queued');
  assert.equal((await f.call()).status, 200);
  assert.equal(f.inserts.length, 1);
  assert.ok(responses.some(r => r.status === 200));
  for (const [options, expected] of [[{ active: true }, 200], [{ count: 3 }, 429], [{ status: 'cooking' }, 409], [{ authorized: false }, 403], [{ recipe: false }, 409]]) {
    const check = await retryFixture(options);
    assert.equal((await check.call()).status, expected);
    assert.equal(check.inserts.length, 0);
  }
  const last = await retryFixture({ count: 2 });
  assert.equal((await last.call()).status, 200);
  assert.equal(last.inserts.length, 1);
});
