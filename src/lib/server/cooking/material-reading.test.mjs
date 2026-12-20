import test from 'node:test';
import assert from 'node:assert/strict';
import { loader } from '../../../../scripts/sim-kizuki/runtime.mjs';

// 写真・会話・読み取りのすべてが架空。外部通信や実際の素材は使わない。
const load = loader({});
const { createMaterialBook, addMaterial, confirmMaterial, trustedMaterials, materialContext, parseMaterialBook, storedMediaReading } = await load('src/lib/server/cooking/material-book.ts');
const { addReading } = await load('src/lib/server/cooking/material-reading.ts');
const media = [{ id: 'clip-1', kind: 'video' }, { id: 'photo-1', kind: 'photo' }];
const book = () => createMaterialBook('fictional', { title: '風車の公園', who: 'ナギ', where: '架空市', when: '2026-11-01' });
const reading = () => ({
  version: 1, status: 'ready', unread: [],
  clips: { 'clip-1': {
    durationSec: 6, summary: '青い帽子の人が風車の前で笑っている', sure: true, notice: '風車が回っている',
    moments: [{ from: 1, to: 3, what: '手を振っている', energy: 5, sure: true }, { from: 3, to: 4, what: '何かを持ち上げている', energy: 3, sure: false }],
    best: { from: 1, to: 4 }, face: { x: .45, y: .3 }, sharp_at: 2.5,
    speech: [{ from: .5, to: 1, text: 'すごい', sure: true }, { from: 2, to: 3, text: '明日も来よう', sure: false }],
    hasAudio: true, volume: [{ at: .5, db: -15 }, { at: 1, db: -8 }],
  } },
  photos: { 'photo-1': { what: '黄色い風車が並んでいる', sure: true, subject: { x: .5, y: .4, w: .8, h: .6 }, detail: { x: .7, y: .4, what: '赤い小さな旗' }, energy: 3, people: 0, colors: ['#ffff00'] } },
  metrics: { elapsedMs: 18, frames: 12, transcribedSeconds: 6, estimatedUsd: .003, model: 'fake', inputTokens: 100, outputTokens: 100 },
});

test('読んだ動画・音・写真を同じ素材帳へ、媒体IDと区間と使い道つきで入れる', () => {
  const result = addReading(book(), reading(), media);
  assert.equal(result.items.filter(i => i.source === 'registration').length, 4);
  const moment = result.items.find(i => i.text === '手を振っている');
  assert.equal(moment.mediaId, 'clip-1');
  assert.deepEqual([moment.from, moment.to], [1, 3]);
  assert.deepEqual(moment.uses, { video: ['scene', 'peak'], self: [] });
  const speech = result.items.find(i => i.text === 'すごい');
  assert.equal(speech.kind, 'sound');
  assert.deepEqual(speech.uses.video, ['sound']);
  assert.ok(result.items.some(i => i.text === '赤い小さな旗' && i.mediaId === 'photo-1'));
  assert.equal(result.reading.clips['clip-1'].sharp_at, 2.5);
});

test('あやしい音と場面は保存するが、問いの断定材料に渡さない', () => {
  const result = addReading(book(), reading(), media);
  assert.ok(result.items.some(i => i.text === '明日も来よう' && !i.sure));
  const context = materialContext(result);
  assert.equal(context.includes('明日も来よう'), false);
  assert.equal(context.includes('何かを持ち上げている'), false);
  assert.ok(context.includes('すごい'));
  assert.ok(JSON.parse(context).uncertain.every(i => !('text' in i)));
});

test('写真から関係を決めた読み取りは確かとして使わない', () => {
  const raw = reading();
  raw.photos['photo-1'].what = '兄弟が並んでいる';
  raw.clips['clip-1'].moments[0].what = '恋人が手を振っている';
  const result = addReading(book(), raw, media);
  assert.equal(trustedMaterials(result).some(i => /兄弟|恋人/u.test(i.text)), false);
  assert.equal(materialContext(result).includes('兄弟'), false);
});

test('本人の訂正で確かになり、再送・読み戻しでも訂正と元の文字を保つ', () => {
  const initial = addReading(book(), reading(), media);
  const uncertain = initial.items.find(i => i.text === '明日も来よう');
  const confirmed = confirmMaterial(initial, uncertain.id, '旗が大きい');
  const repeated = addReading(confirmed, reading(), media);
  assert.equal(repeated.items.length, confirmed.items.length, '同じ読み取りは重複させない');
  const loaded = parseMaterialBook(JSON.parse(JSON.stringify(repeated)), 'fictional');
  assert.equal(loaded.items.find(i => i.id === uncertain.id).text, '明日も来よう');
  assert.equal(trustedMaterials(loaded).filter(i => i.kind === 'sound').map(i => i.text).join('、'), 'すごい、旗が大きい');
  assert.equal(loaded.reading.clips['clip-1'].speech[1].text, '明日も来よう', '生の読み取りは上書きしない');
  assert.equal(materialContext(loaded).includes('明日も来よう'), false);
});

test('読み直しで変わった原文も残し、前の本文を現在の根拠にしない', () => {
  const initial = addReading(book(), reading(), media);
  const changed = reading();
  changed.clips['clip-1'].summary = '青い帽子の人が風車に近づいている';
  const next = addReading(initial, changed, media);
  const old = next.items.find(i => i.text === reading().clips['clip-1'].summary);
  assert.equal(old.retired, true);
  assert.equal(materialContext(next).includes(old.text), false);
  assert.ok(materialContext(next).includes(changed.clips['clip-1'].summary));
});

test('失敗した再準備も本人の言葉と登録を残し、読めたふりをしない', () => {
  let initial = addReading(book(), reading(), media);
  initial = addMaterial(initial, { id: 'owner:1', kind: 'keep', source: 'owner', sure: true, text: '風車の音を覚えていたい', uses: { video: ['ending'], self: ['valued'] } });
  const failed = { version: 1, status: 'unavailable', clips: {}, photos: {}, unread: media.map(m => m.id), metrics: { elapsedMs: 90000, frames: 0, transcribedSeconds: 0, estimatedUsd: 0 } };
  const result = addReading(initial, failed, media);
  assert.equal(result.reading.status, 'unavailable');
  assert.equal(result.items.length, initial.items.length);
  assert.equal(trustedMaterials(result).filter(i => i.source === 'reading').length, 0);
  assert.ok(materialContext(result).includes('風車の音を覚えていたい'));
  assert.equal(parseMaterialBook(JSON.parse(JSON.stringify(result)), 'fictional').items.filter(i => i.retired).length, initial.items.filter(i => i.source === 'reading').length);
});

test('媒体ID・種類の違う結果を別の写真に結びつけない', () => {
  const raw = reading();
  raw.photos.other = raw.photos['photo-1'];
  const result = addReading(book(), raw, [{ id: 'clip-1', kind: 'photo' }, { id: 'photo-1', kind: 'photo' }]);
  assert.equal(Object.keys(result.reading.clips).length, 0);
  assert.deepEqual(Object.keys(result.reading.photos), ['photo-1']);
  assert.deepEqual(result.reading.unread, ['clip-1']);
  assert.equal(result.reading.status, 'partial');
  assert.ok(result.items.filter(i => i.source === 'reading').every(i => i.mediaId === 'photo-1'));
});

test('保存済みの壊れた区間・座標・料金・コマ数を使わず、本人の言葉は残す', () => {
  for (const mutate of [
    r => { r.clips['clip-1'].best = { from: 5, to: 1 }; },
    r => { r.photos['photo-1'].subject.x = 2; },
    r => { r.clips['clip-1'].sharp_at = NaN; },
    r => { r.metrics.estimatedUsd = .16; },
    r => { r.metrics.frames = 121; },
  ]) {
    const raw = reading(); mutate(raw);
    assert.equal(storedMediaReading(raw), undefined);
    const initial = addMaterial(book(), { id: 'own', kind: 'words', source: 'owner', sure: true, text: '風車が大きい', uses: { video: ['quote'], self: [] } });
    const loaded = parseMaterialBook({ ...initial, reading: raw }, 'fictional');
    assert.equal(loaded.reading, undefined);
    assert.ok(loaded.items.some(i => i.id === 'own'));
  }
});

test('20素材の読み取りを保存し直しても、11枚目以降の場面を失わない', () => {
  const raw = reading();
  raw.photos = Object.fromEntries(Array.from({ length: 19 }, (_, index) => [`photo-${index + 1}`, { ...raw.photos['photo-1'] }]));
  const selected = [{ id: 'clip-1', kind: 'video' }, ...Object.keys(raw.photos).map(id => ({ id, kind: 'photo' }))];
  const collected = addReading(book(), raw, selected);
  const loaded = parseMaterialBook(JSON.parse(JSON.stringify(collected)), 'fictional');
  assert.equal(Object.keys(loaded.reading.photos).length, 19);
  assert.equal(loaded.reading.clips['clip-1'].summary, raw.clips['clip-1'].summary);
  assert.equal(loaded.items.some(item => item.mediaId === 'photo-19'), true);
  const unread = { ...raw, status: 'unavailable', clips: {}, photos: {}, unread: selected.map(item => item.id) };
  assert.equal(storedMediaReading(unread).unread.length, 20);
  raw.photos.overflow = raw.photos['photo-1'];
  assert.equal(storedMediaReading(raw), undefined, '選択上限より多い結果は採用しない');
});

test('30秒の終わりの場面・原音を素材帳の保存と読み戻しで失わない', () => {
  const raw = reading();
  const clip = raw.clips['clip-1'];
  clip.durationSec = 30;
  clip.best = { from: 27, to: 30 };
  clip.sharp_at = 29.5;
  clip.moments = [{ from: 27, to: 30, what: '最後に風車が回る', energy: 5, sure: true }];
  clip.speech = [{ from: 28, to: 29.5, text: '最後の見本', sure: true }];
  clip.volume = Array.from({ length: 60 }, (_, i) => ({ at: i / 2, db: -15 }));
  raw.metrics.transcribedSeconds = 90;
  raw.metrics.frames = 120;
  const saved = addReading(book(), raw, media);
  const loaded = parseMaterialBook(JSON.parse(JSON.stringify(saved)), 'fictional');
  assert.deepEqual(loaded.reading.clips['clip-1'].best, { from: 27, to: 30 });
  assert.equal(loaded.reading.clips['clip-1'].volume.at(-1).at, 29.5);
  assert.ok(loaded.items.some(item => item.kind === 'sound' && item.from === 28 && item.text === '最後の見本'));
  clip.durationSec = 30.1;
  assert.equal(storedMediaReading(raw), undefined, '受け付ける30秒の上限は広げない');
});
