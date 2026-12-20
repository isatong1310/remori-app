import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEditPlan, validEditPlan } from './edit-plan.mjs';
import { buildVideoProps } from './plan.mjs';

const owner = (id, text, extra = {}) => ({ id, text, kind: 'scene', source: 'owner', sure: true, mediaId: 'p1', uses: { video: ['scene'], self: [] }, ...extra });
const original = owner('answer:1', 'バスに乗った。');
const book = items => ({ version: 1, memoryId: 'fictional', items, askedQuestionIds: [] });
const media = [{ id: 'p1', kind: 'photo', storage_path: 'p1.png' }];
const saved = buildEditPlan({ book: book([original]), media });
const input = { plan: { materials_version: 1, scenes: [{ media_id: 'p1' }], edit: saved }, memory: { title: '架空の思い出' }, media };
const signed = async path => `http://127.0.0.1/${path}`;
const withoutActivity = cue => Object.fromEntries(Object.entries(cue).filter(([key]) => !['activity', 'evidenceId'].includes(key)));

test('保存した行動は同じ本人の根拠が残るときだけ描画へ渡す', async () => {
  assert.ok(saved.remori.some(cue => cue.activity === 'bus'));
  const result = await buildVideoProps({ ...input, book: book([original]) }, signed);
  assert.deepEqual(result.edit.remori, saved.remori);
  assert.ok(validEditPlan(result.edit));
});

test('旧v2の保存済み動画も素材帳があれば絵の反応へ更新し、本人の言葉を足さない', async () => {
  const old = { ...saved, presentationVersion: undefined, remori: saved.remori.map(withoutActivity), preferences: { pace: 'gentle', length: 'full' } };
  const visualBook = { ...book([]), reading: { photos: { p1: { sure: true, what: '赤いバス', label: 'バス' } }, clips: {} } };
  const result = await buildVideoProps({ ...input, plan: { ...input.plan, edit: old }, book: visualBook }, signed);
  assert.ok(result.edit.remori.some(c => c.activity === 'bus' && c.evidenceId.startsWith('reading:photo:')));
  assert.equal(result.edit.preferences.pace, 'gentle');
  assert.equal(result.edit.preferences.length, 'full');
  assert.equal(result.edit.quote.text, '');
  assert.equal(result.edit.ending.text, '');
  assert.equal(result.edit.insight, undefined);
  assert.ok(validEditPlan(result.edit));
  const noBook = await buildVideoProps({ ...input, plan: { ...input.plan, edit: old } }, signed);
  assert.equal(noBook.edit.duration, old.duration);
  assert.ok(noBook.edit.remori.every(c => !c.activity));
});

test('保存済みの第4版にも門・水辺・ドームの反応を適用し、字幕と音楽の希望を変えない', async () => {
  for (const [what, label, activity] of [['門のある入口', '石造りの入口', 'walk'], ['夜の水辺に光が映る', '夜の水辺', 'photo'], ['金色のドームの建物', '金色のドーム', 'photo']]) {
    const currentBook = { ...book([]), reading: { photos: { p1: { sure: true, what, label } }, clips: {} } };
    const current = buildEditPlan({ book: currentBook, media, preferences: { pace: 'gentle', length: 'full', music: 'calm' } });
    const old = { ...current, presentationVersion: 4, remori: current.remori.map(withoutActivity) };
    assert.ok(validEditPlan(old), '直前版の保存された編集も読める');
    const result = await buildVideoProps({ ...input, plan: { ...input.plan, edit: old }, book: currentBook }, signed);
    assert.equal(result.edit.presentationVersion, 6);
    assert.ok(result.edit.remori.some(cue => cue.activity === activity && cue.evidenceId.startsWith('reading:photo:')), what);
    assert.deepEqual(result.edit.preferences, current.preferences);
    assert.equal(result.edit.music.file, 'sounds/memory-calm.wav');
    assert.deepEqual(result.edit.shots.map(shot => shot.readingLabel), current.shots.map(shot => shot.readingLabel));
    assert.equal(result.edit.quote.text, '');
    assert.equal(result.edit.ending.text, '');
    assert.deepEqual(result.edit.texts, []);
    assert.equal(result.edit.insight, undefined);
    assert.ok(validEditPlan(result.edit));
    const ungrounded = await buildVideoProps({ ...input, plan: { ...input.plan, edit: old }, book: null }, signed);
    assert.equal(ungrounded.edit.presentationVersion, 4, '素材帳がない旧記録を想像で作り直さない');
    assert.ok(ungrounded.edit.remori.every(cue => !cue.activity));
  }
});

test('読み取りの反応も、読み直して根拠が変わったら保存済みの絵を外す', async () => {
  const make = what => ({ ...book([]), reading: { photos: { p1: { sure: true, what, label: 'バス' } }, clips: {} } });
  const b = make('赤いバス');
  const visual = buildEditPlan({ book: b, media });
  const output = await buildVideoProps({ ...input, plan: { ...input.plan, edit: visual }, book: make('青いバス') }, signed);
  assert.ok(output.edit.remori.every(c => !c.activity));
  assert.equal(output.edit.duration, visual.duration);
  assert.equal(output.edit.quote.text, '');
});

test('素材帳なし・失効・言い直し・別IDの根拠では保存した行動だけ取り除く', async () => {
  const before = JSON.stringify(saved);
  for (const changedBook of [
    null,
    book([{ ...original, retired: true }]),
    book([{ ...original, supersededBy: 'answer:2' }, owner('answer:2', 'バスには乗らなかった。')]),
    book([{ ...original, supersededBy: 'answer:2' }, owner('answer:2', '電車に乗った。')]),
    book([owner('answer:2', 'バスに乗った。')]),
    book([{ ...original, source: 'reading' }]),
    book([{ ...original, mediaId: 'p2' }]),
  ]) {
    const result = await buildVideoProps({ ...input, book: changedBook }, signed);
    assert.ok(result.edit.remori.every(cue => cue.activity === undefined && cue.evidenceId === undefined));
    assert.deepEqual(result.edit.remori, saved.remori.map(withoutActivity));
    assert.equal(result.edit.duration, saved.duration);
    assert.deepEqual(result.edit.texts, saved.texts);
    assert.ok(validEditPlan(result.edit));
  }
  assert.equal(JSON.stringify(saved), before, '保存された編集表の原本を書き換えない');
});

test('保存済みの第5版も絵の回数を抑え、根拠失効後に同じ絵が続く抜け道を閉じる', async () => {
  const pictures = ['バス', '電車', 'バス', '金色のドーム', '夜の水辺', '運河の建物'];
  const allMedia = pictures.map((_, i) => ({ id: `p${i}`, kind: 'photo', storage_path: `p${i}.png` }));
  const currentBook = { ...book([]), reading: { clips: {}, photos: Object.fromEntries(pictures.map((what, i) => [`p${i}`, { what, sure: true, people: 0 }])) } };
  const current = buildEditPlan({ book: currentBook, media: allMedia });
  const request = { ...input, media: allMedia, book: currentBook, plan: { materials_version: 1, scenes: allMedia.map(m => ({ media_id: m.id })), edit: current } };
  assert.deepEqual(current.remori.filter(c => c.activity).map(c => c.activity), ['bus', 'train', 'bus', 'photo']);
  const old = structuredClone(current); old.presentationVersion = 5;
  for (const cue of old.remori.filter(c => ['p4', 'p5'].includes(c.mediaId))) Object.assign(cue, { activity: 'photo', evidenceId: current.remori.find(c => c.activity === 'photo').evidenceId.replace('p3', cue.mediaId) });
  assert.ok(validEditPlan(old));
  const upgraded = await buildVideoProps({ ...request, plan: { ...request.plan, edit: old } }, signed);
  assert.equal(upgraded.edit.presentationVersion, 6);
  assert.equal(upgraded.edit.remori.filter(c => c.activity === 'photo').length, 1);
  assert.ok(validEditPlan(upgraded.edit));
  const corrected = structuredClone(currentBook); corrected.reading.photos.p1.sure = false;
  const rendered = await buildVideoProps({ ...request, book: corrected }, signed);
  assert.deepEqual(rendered.edit.remori.filter(c => c.activity).map(c => c.activity), ['bus', 'photo'], '電車が外れた後のバス→通常本体→バスも抑える');
  assert.deepEqual(rendered.edit.texts, current.texts);
  assert.equal(rendered.edit.duration, current.duration);
  assert.ok(validEditPlan(rendered.edit));
});

test('予算で選んだ別対象も同じ根拠なら保持し、人物保護は描画直前に再照合する', async () => {
  const allMedia = ['p0', 'p1'].map(id => ({ id, kind: 'photo', storage_path: `${id}.png` }));
  const currentBook = { ...book([]), reading: { clips: {}, photos: {
    p0: { sure: true, what: '赤いバス', people: 0 }, p1: { sure: true, what: 'バスの横に花壇とチューリップ', people: 0 },
  } } };
  const current = buildEditPlan({ book: currentBook, media: allMedia });
  assert.deepEqual(current.remori.filter(c => c.activity).map(c => c.activity), ['bus', 'flower']);
  const request = { ...input, media: allMedia, book: currentBook, plan: { materials_version: 1, scenes: allMedia.map(m => ({ media_id: m.id })), edit: current } };
  const output = await buildVideoProps(request, signed);
  assert.deepEqual(output.edit.remori, current.remori);
  assert.ok(output.edit.shots.every(shot => shot.allowArtOverlap));
  for (const nextBook of [null, { ...currentBook, reading: { ...currentBook.reading, photos: {
    p0: { ...currentBook.reading.photos.p0, people: null }, p1: { ...currentBook.reading.photos.p1, detail: { what: '少年の顔' } },
  } } }]) {
    const protectedOutput = await buildVideoProps({ ...request, book: nextBook }, signed);
    assert.ok(protectedOutput.edit.shots.every(shot => shot.allowArtOverlap === false));
    assert.equal(protectedOutput.edit.duration, current.duration);
  }
});
