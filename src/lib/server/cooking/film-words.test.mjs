import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { database, loader } from '../../../../video/review/1102_07/runtime.mjs';
import { buildVideoProps } from '../../../../video/plan.mjs';
import { buildEditPlan, validEditPlan, inspectEditPlan } from '../../../../video/edit-plan.mjs';

// 実行役が保存した架空3人の返却を使う。API・Storage・認証へ接続せず、
// 最終確認の直前だけをメモリ内で再現し、実words routeから動画propsまで通す。
for (const [persona, acceptedInsight] of [['talkative', true], ['misheard', false], ['brief', false]]) {
  test(`返却${persona}：本人確認後も全文・合意状態・音同期を保ち、動画は1回だけ注文する`, async () => {
    const path = new URL(`../../../../video/review/1102_07/${persona}/state.json`, import.meta.url);
    const originalBytes = await readFile(path, 'utf8');
    const original = JSON.parse(originalBytes), snapshot = JSON.stringify(original);
    const state = structuredClone(original), db = database();
    Object.assign(db.tables, state.tables);
    const memory = db.tables.memories[0], plan = db.tables.recipes[0].plan;
    let book = JSON.parse(state.storage[`${memory.id}/_materials.json`]);
    assert.equal(plan.insight_confirmed, acceptedInsight, '3人の合意・否定の返却条件を保つ');
    assert.equal(plan.word_review.state, 'confirmed', '実行役が最終確認まで終えた返却を使う');
    const expected = {
      quote: plan.word_review.quote,
      keep: plan.word_review.keep_quote,
      insight: acceptedInsight ? plan.insight_sentence : '',
      label: acceptedInsight ? plan.insight_label : '',
    };
    assert.equal(plan.quote, expected.quote);
    assert.equal(plan.keep_quote, expected.keep);
    if (acceptedInsight) assert.ok(expected.insight && expected.label);
    // 元ファイルには触れず、同じ本人入力を確定する直前へ戻す。
    plan.word_review.state = 'pending';
    db.tables.render_jobs = [];
    const load = loader({
      'src/lib/server/clients.ts': { supabase: db },
      'src/lib/server/api.ts': {
        requireMemory: async () => memory,
        parseBody: async (request, schema) => schema.safeParse(await request.json()),
        jsonError: (status, error) => Response.json({ error }, { status }),
      },
      'src/lib/server/locks.ts': { acquireLock: async () => 'fixture-lock', releaseLock: async () => {} },
      'src/lib/server/cooking/material-store.ts': { loadMaterialBook: async () => book, saveMaterialBook: async next => { book = next; } },
      'src/lib/server/memories.ts': { listMedia: async () => db.tables.media },
    });
    const { PATCH, POST } = await load('src/app/api/p/[pageId]/words/route.ts');
    const preferences = persona === 'talkative' ? { pace: 'brisk', length: 'short', music: 'bright' } : persona === 'misheard' ? { pace: 'gentle', length: 'full', music: 'none' } : undefined;
    if (preferences) {
      const invalidMusic = await PATCH(new Request('http://localhost/fixture/words', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ quote: expected.quote, keep_quote: expected.keep, preferences: { ...preferences, music: 'https://untrusted.invalid/song.mp3' } }) }), { params: Promise.resolve({ pageId: 'fictional-review-page' }) });
      assert.equal(invalidMusic.status, 400, '権利を確認していない外部音源や未知の選択を受け取らない');
      const saved = await PATCH(new Request('http://localhost/fixture/words', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ quote: expected.quote, keep_quote: expected.keep, preferences }) }), { params: Promise.resolve({ pageId: 'fictional-review-page' }) });
      assert.equal(saved.status, 200);
      const oldClient = await PATCH(new Request('http://localhost/fixture/words', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ quote: expected.quote, keep_quote: expected.keep, preferences: { pace: preferences.pace, length: preferences.length } }) }), { params: Promise.resolve({ pageId: 'fictional-review-page' }) });
      assert.equal(oldClient.status, 200, 'BGMを知らないアプリがテンポを保存しても、音楽の選択を消さない');
    }
    const request = new Request('http://localhost/fixture/words', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ quote: expected.quote, keep_quote: expected.keep,
        ...(plan.word_review.speech ? { speech: plan.word_review.speech.map(({ id, text, confirmed }) => ({ id, text, confirmed })) } : {}) }),
    });
    const response = await POST(request, { params: Promise.resolve({ pageId: 'fictional-review-page' }) });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    const next = db.tables.recipes[0].plan;
    assert.equal(next.word_review.state, 'confirmed');
    assert.equal(db.tables.render_jobs.length, 1);
    assert.equal(db.tables.render_jobs[0].memory_id, memory.id);
    assert.equal(db.queries.filter(query => query.table === 'render_jobs' && query.action === 'insert').length, 1);
    assert.ok(db.queries.every(query => ['recipes', 'render_jobs'].includes(query.table)), '検証用DB以外へ広げない');
    const props = await buildVideoProps({ plan: next, media: db.tables.media, memory, book }, async storagePath => `http://localhost/fixture/${storagePath}`);
    const edit = props.edit;
    assert.ok(validEditPlan(edit), '再構築した編集表が描画可能');
    assert.ok(edit.duration <= 90);
    assert.deepEqual(edit.preferences, preferences ?? { pace: 'natural', length: 'auto' }, '保存→再開→古いアプリの省略確認でも選択を保持');
    assert.deepEqual(next.word_review.preferences, edit.preferences);
    assert.equal(edit.music?.file, preferences?.music === 'none' ? undefined : preferences?.music === 'bright' ? 'sounds/memory-bright.wav' : 'sounds/memory-thread.wav');
    assert.ok(edit.audio.length > 0, '音楽なしでも、撮った動画の音は残る');
    if (preferences) {
      const regular = buildEditPlan({ book, media: db.tables.media, raw: next.editing, quote: expected.quote, keepQuote: expected.keep, peakMediaId: next.peak_media_id, insightConfirmed: acceptedInsight, insightLabel: expected.label, insightSentence: expected.insight });
      assert.ok(preferences.length === 'short' ? edit.duration < regular.duration : edit.duration > regular.duration, '希望が表示値だけでなく最終の動画尺へ反映される');
    }
    const combined = kind => edit.texts.filter(text => text.kind === kind).map(text => text.text).join('');
    assert.equal(combined('owner'), expected.quote, '山場の本人文を欠落・重複・言い換えなしで渡す');
    assert.equal(combined('keep'), expected.keep, '残したい理由の全文を渡す');
    assert.equal(combined('insight'), expected.label, 'yesした同じ見出しだけを動画へ。新しい要約は作らない');
    if (acceptedInsight) {
      assert.equal(edit.insight.confirmed, true);
      assert.equal(edit.insight.text, expected.insight);
      assert.equal(edit.insight.label, expected.label);
    } else {
      assert.equal(edit.insight, undefined);
      assert.ok(!edit.texts.some(text => text.kind === 'insight'));
    }
    const inspection = inspectEditPlan(edit);
    assert.deepEqual(inspection.syncErrors, []);
    assert.deepEqual(inspection.repeatedSourceIntervals, []);
    assert.ok(edit.shots.every(shot => !shot.caption), '最終確認前の会話候補を通常字幕へ戻さない');
    for (const audio of edit.audio) {
      const shot = edit.shots.find(item => item.kind === 'video' && item.mediaId === audio.mediaId);
      assert.ok(shot);
      assert.equal(audio.at, shot.at); assert.equal(audio.from, shot.from); assert.equal(audio.to, shot.to);
    }
    assert.equal(JSON.stringify(original), snapshot, '読み込んだ返却を変更しない');
    assert.equal(await readFile(path, 'utf8'), originalBytes, '返却ファイルのバイト列を変更しない');
  });
}

test('素材帳が読めない確認はpendingを保ち、返信断の再送も一度だけ注文し、受理後の変更を成功にしない', async () => {
  const path = new URL('../../../../video/review/1102_07/talkative/state.json', import.meta.url);
  const originalBytes = await readFile(path, 'utf8'), state = JSON.parse(originalBytes), db = database();
  Object.assign(db.tables, state.tables);
  const memory = db.tables.memories[0], plan = db.tables.recipes[0].plan;
  plan.word_review.state = 'pending';
  db.tables.render_jobs = [];
  const pending = JSON.stringify(plan);
  const availableBook = JSON.parse(state.storage[`${memory.id}/_materials.json`]);
  let book = null, saves = 0, releases = 0;
  const load = loader({
    'src/lib/server/clients.ts': { supabase: db },
    'src/lib/server/api.ts': {
      requireMemory: async () => memory,
      parseBody: async (request, schema) => schema.safeParse(await request.json()),
      jsonError: (status, error, errorCode) => Response.json({ error, ...(errorCode ? { errorCode } : {}) }, { status }),
    },
    'src/lib/server/locks.ts': { acquireLock: async () => 'fixture-lock', releaseLock: async () => { releases++; } },
    'src/lib/server/cooking/material-store.ts': { loadMaterialBook: async () => book, saveMaterialBook: async next => { book = next; saves++; } },
    'src/lib/server/memories.ts': { listMedia: async () => db.tables.media },
  });
  const { POST, PATCH } = await load('src/app/api/p/[pageId]/words/route.ts');
  const words = { quote: plan.word_review.quote, keep_quote: plan.word_review.keep_quote, preferences: { pace: 'brisk', length: 'short', music: 'calm' } };
  const confirm = () => POST(new Request('http://localhost/fixture/words', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(words),
  }), { params: Promise.resolve({ pageId: 'fictional-review-page' }) });

  assert.equal((await confirm()).status, 503);
  assert.equal(JSON.stringify(db.tables.recipes[0].plan), pending, '本人の言葉と希望を古い編集表で確定しない');
  assert.equal(db.tables.recipes[0].plan.word_review.state, 'pending');
  assert.equal(db.tables.render_jobs.length, 0);
  assert.equal(saves, 0); assert.equal(releases, 1, '再試行できるよう失敗時もロックを返す');

  book = availableBook;
  assert.equal((await confirm()).status, 200);
  const next = db.tables.recipes[0].plan;
  assert.equal(next.word_review.state, 'confirmed');
  assert.deepEqual(next.word_review.preferences, words.preferences);
  assert.deepEqual(next.edit.preferences, words.preferences);
  assert.equal(next.edit.music.file, 'sounds/memory-calm.wav');
  assert.equal(next.edit.quote.text, words.quote); assert.equal(next.edit.ending.text, words.keep_quote);
  assert.ok(validEditPlan(next.edit));
  assert.equal(db.tables.render_jobs.length, 1);
  assert.equal(saves, 1); assert.equal(releases, 2);
  const accepted = JSON.stringify(db.tables.recipes[0].plan);
  assert.equal((await confirm()).status, 200, '同じ注文の返信だけ途切れた場合は、そのまま再送できる');
  assert.equal(db.tables.render_jobs.length, 1);
  const firstQuote = words.quote;
  words.quote = '返信が届かなかったあとに、直した言葉。';
  const changed = await confirm();
  assert.equal(changed.status, 409);
  assert.equal((await changed.json()).errorCode, 'ALREADY_CONFIRMED');
  assert.equal(JSON.stringify(db.tables.recipes[0].plan), accepted, '受理済みの動画と違う言葉を保存しない');
  assert.equal(db.tables.render_jobs.length, 1);
  words.quote = firstQuote; words.preferences.music = 'bright';
  assert.equal((await (await confirm()).json()).errorCode, 'ALREADY_CONFIRMED', '音楽だけの変更も黙って無視しない');
  const patch = () => PATCH(new Request('http://localhost/fixture/words', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(words) }), { params: Promise.resolve({ pageId: 'fictional-review-page' }) });
  assert.equal((await (await patch()).json()).errorCode, 'ALREADY_CONFIRMED', '自動保存でも編集を閉じられる');
  db.tables.render_jobs = [];
  assert.equal((await (await patch()).json()).errorCode, 'ALREADY_CONFIRMED');
  assert.equal(db.tables.render_jobs.length, 1, '確定後の注文保存だけ失敗していたら元の一件を回復する');
  memory.status = 'served';
  const orders = db.queries.filter(query => query.table === 'render_jobs').length;
  assert.equal((await (await confirm()).json()).errorCode, 'ALREADY_CONFIRMED');
  assert.equal(db.queries.filter(query => query.table === 'render_jobs').length, orders, '結んだ動画には注文を作り直さない');
  assert.equal(JSON.stringify(db.tables.recipes[0].plan), accepted);
  assert.equal(await readFile(path, 'utf8'), originalBytes, '保存された実返却は書き換えない');
});
