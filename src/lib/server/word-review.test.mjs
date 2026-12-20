import test from 'node:test';
import assert from 'node:assert/strict';
import { database, loader } from '../../../scripts/sim-kizuki/runtime.mjs';
import { reviewedRenderId } from './render-order.mjs';
import * as editingApi from '../../../video/edit-plan.mjs';
const pure = loader({});
const { createWordReview, wordReviewOf } = await pure('src/lib/word-review.ts');
const { createMaterialBook, addMaterial, trustedMaterials } = await pure('src/lib/server/cooking/material-book.ts');
const { speechToReview } = await pure('src/lib/server/cooking/word-materials.ts');
const ctx = { params: Promise.resolve({ pageId: 'p1' }) };
const words = { quote: '汽車でほっとした。', keep_quote: 'ひとりで選べた時間を覚えていたい。' };
const request = body => new Request('http://localhost/api', { method: 'POST', body: JSON.stringify(body) });
async function setup({ denied = false, locked = false, book = null } = {}) {
  const db = database();
  db.tables.recipes = [{ memory_id: 'm1', plan: { ...words, scenes: [{media_id:'p1'}], word_review: createWordReview(words.quote, words.keep_quote, ['風車の音が心地よかった。']) } }];
  let releases = 0;
  if (book) {
    db.tables.recipes[0].plan.materials_version = 1;
    db.tables.recipes[0].plan.word_review.speech = speechToReview(book);
  }
  db.tables.recipes[0].plan.quality = { selected_count: 1, scene_count: 1, said_scene_count: 0, keep_quote: 1, keep_asked: 1, words_edited: 0, turn_count: 6 };
  const load = loader({
    '@/lib/server/clients': { supabase: db },
    '@/lib/server/api': { requireMemory: async () => denied ? new Response(null,{status:403}) : { id: 'm1', status: 'simmering' }, parseBody: async (r,s) => s.safeParse(await r.json()), jsonError: (status,error,errorCode) => Response.json({error,...(errorCode?{errorCode}:{})},{status}) },
    '@/lib/server/locks': { acquireLock: async () => locked ? null : 'lock', releaseLock: async () => { releases++; } },
    '@/lib/server/render-order.mjs': { reviewedRenderId },
    '@/lib/server/cooking/material-store': { loadMaterialBook: async () => book, saveMaterialBook: async (next) => { book = next; } },
    '../../../../video/edit-plan.mjs': editingApi,
    '@/lib/server/memories': { listMedia: async () => [{id:'v1',kind:'video',duration_sec:3}] },
  });
  const route = await load('src/app/api/p/[pageId]/words/route.ts');
  return { db, route, releases: () => releases, book: () => book };
}
test('1102_04：期限外・他人・ロック中は言葉を読まず書かない', async () => {
  for (const options of [{denied:true},{locked:true}]) {
    const {db,route}=await setup(options);
    assert.equal((await route.POST(request(words),ctx)).status,options.denied?403:409);
    assert.equal(db.queries.length,0);
  }
});

test('1102_06：あやしい声は空欄で渡し、本人が確かめた原文だけを同じ素材帳へ戻す', async () => {
  const book = addMaterial(createMaterialBook('m1'), { id:'sound:v1:0', kind:'sound', source:'reading', sure:false, text:'誤った推測', mediaId:'v1', from:1,to:2,uses:{video:['sound'],self:[]} });
  const run = await setup({book});
  assert.equal(run.db.tables.recipes[0].plan.word_review.speech[0].text, '');
  const edit = {...words, speech:[{id:'sound:v1:0',text:'あっ、青い風車だ',confirmed:true}]};
  assert.equal((await run.route.PATCH(request(edit),ctx)).status,200);
  assert.equal(trustedMaterials(run.book()).length,0);
  assert.equal((await run.route.POST(request(edit),ctx)).status,200);
  const sound=trustedMaterials(run.book()).find(s=>s.kind==='sound');
  assert.equal(sound.text,'あっ、青い風車だ'); assert.equal(sound.from,1); assert.equal(sound.source,'owner');
  assert.ok(!trustedMaterials(run.book()).some(s=>s.text==='誤った推測'));
  const foreign=await setup({book});
  assert.equal((await foreign.route.POST(request({...words,speech:[{id:'other',text:'言葉',confirmed:true}]}),ctx)).status,400);
  assert.equal(foreign.db.tables.render_jobs,undefined);
  const skipped=await setup({book});
  assert.equal((await skipped.route.POST(request(words),ctx)).status,200);
  assert.ok(!trustedMaterials(skipped.book()).some(s=>s.kind==='sound'));
});
test('1102_04：書き直しを保存して再開し、確認した1回だけ動画を注文する', async () => {
  const {db,route,releases}=await setup();
  const edited={quote:'きしゃでほっとした。',keep_quote:'帰り道を、自分で選べたから。'};
  assert.equal((await route.PATCH(request(edited),ctx)).status,200);
  let plan=db.tables.recipes[0].plan;
  assert.equal(plan.word_review.state,'pending'); assert.equal(plan.word_review.edited,true);
  assert.equal(plan.quality.words_edited,1); assert.equal(plan.quality.keep_quote,1);
  assert.equal(wordReviewOf(plan).keep_quote,edited.keep_quote); assert.equal(plan.quote,edited.quote);
  assert.equal(db.tables.render_jobs,undefined);
  assert.equal((await route.POST(request(edited),ctx)).status,200);
  const changed = await route.POST(request(words),ctx);
  assert.equal(changed.status,409);
  assert.equal((await changed.json()).errorCode,'ALREADY_CONFIRMED');
  assert.equal((await route.POST(request({...edited,preferences:{pace:'natural',length:'auto',music:'warm'}}),ctx)).status,200,'未指定と既定の音楽は同じ注文として再送できる');
  plan=db.tables.recipes[0].plan;
  assert.equal(plan.word_review.state,'confirmed'); assert.equal(plan.quote,edited.quote);
  assert.equal(db.tables.render_jobs.length,1); assert.equal(db.tables.render_jobs[0].id,reviewedRenderId('m1'));
  assert.equal((await route.PATCH(request(words),ctx)).status,409);
  assert.equal(releases(),5);
});
test('1102_04：修正を強制せず空欄も保存でき、長すぎる言葉は注文しない', async () => {
  const {db,route}=await setup();
  assert.equal((await route.POST(request({...words,quote:'長'.repeat(121)}),ctx)).status,400);
  assert.equal(db.queries.length,0);
  assert.equal((await route.POST(request(words),ctx)).status,200);
  assert.equal(db.tables.recipes[0].plan.word_review.edited,false);
  assert.equal(db.tables.recipes[0].plan.quality.words_edited,0);
  const empty=await setup();
  assert.equal((await empty.route.PATCH(request({quote:'',keep_quote:''}),ctx)).status,200);
  assert.equal(empty.db.tables.recipes[0].plan.quality.keep_quote,0);
});
