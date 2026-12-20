import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEditPlan, validEditPlan, inspectEditPlan, wordPages } from './edit-plan.mjs';
import { buildVideoProps } from './plan.mjs';
import { musicVolumeAt } from './music.mjs';
import { visualShots } from './visual-runs.mjs';
import { readFileSync } from 'node:fs';

const item = (id, kind, text, extra = {}) => ({ id, kind, text, source: 'reading', sure: true, uses: { video: ['scene'], self: [] }, ...extra });
const registration = ['title', 'who', 'where', 'when'].map((kind, i) => item(`reg:${kind}`, kind, ['風車の思い出', '友だち', '風車の町', '2026-11-01〜2026-11-02'][i], { source: 'registration' }));
const media = [{ id: 'v', kind: 'video', duration_sec: 8, storage_path: 'v.mp4' }, ...['p1', 'p2', 'p3'].map(id => ({ id, kind: 'photo', storage_path: `${id}.png` }))];
const book = { version: 1, memoryId: 'fake', askedQuestionIds: [], items: [...registration,
  item('sound', 'sound', '風車だ', { mediaId: 'v', from: 1, to: 2 }),
  item('bad-sound', 'sound', '聞き間違い', { mediaId: 'v', from: 2, to: 3, sure: false }),
  item('own', 'words', '自分の歩幅で歩けた。', { mediaId: 'p1', source: 'owner' }),
  item('keep', 'keep', '風車の音を覚えていたい。', { source: 'owner' })],
  reading: { clips: { v: { sure: true, durationSec: 8, best: { from: 1, to: 5 }, hasAudio: true, face: { x: .1, y: .2 }, sharp_at: 3, speech: [], volume: [{ at: 1, db: -43 }, { at: 1.5, db: -29 }] } },
    photos: { p1: { sure: true, subject: { x: .2, y: .5 }, detail: { x: .7, y: .2 }, people: 1 }, p2: { sure: false }, p3: { sure: true } } } };
const input = { book, media, quote: '自分の歩幅で歩けた。', keepQuote: '風車の音を覚えていたい。', peakMediaId: 'p3' };

test('壊れた編集指定でも、読めない内容を字幕に足さず、途切れない構成になる', () => {
  for (const raw of [null, 'bad', {}, [], { shots: 'bad' }, { shots: [{ mediaId: 'foreign' }] }, { shots: [{ mediaId: 'p1', captionIds: { includes: 1 }, duration: 1e9, from: -10, to: 1e30, motion: 'bad' }] }]) {
    const plan = buildEditPlan({ ...input, raw });
    assert.ok(validEditPlan(plan), JSON.stringify(plan));
    assert.ok(plan.shots.every(shot => shot.focus.x === .5 && shot.focus.y === .5), '実物でずれたAI座標を新しい切り取りの根拠にしない');
    assert.ok(!JSON.stringify(plan).includes('聞き間違い'));
    assert.equal(inspectEditPlan(plan).textOnlySeconds, 0);
  }
  const unknown = buildEditPlan({ ...input, book: { ...book, reading: undefined, items: registration }, raw: { shots: [{ mediaId: 'v', from: 99, to: -20 }] } });
  assert.ok(validEditPlan(unknown));
  assert.equal(unknown.audio.length, 0); assert.equal(unknown.captions.length, 0);
  assert.equal(unknown.quote.text, ''); assert.equal(unknown.ending.text, '');
});

test('原音は画と同一区間の1回だけ。冒頭・写真の下・最後へ繰り返さない', () => {
  const plan = buildEditPlan(input), report = inspectEditPlan(plan);
  assert.equal(plan.version, 2); assert.equal(plan.opening.who, '友だち'); assert.equal(plan.opening.where, '風車の町');
  assert.deepEqual(report.repeatedSourceIntervals, []); assert.deepEqual(report.syncErrors, []);
  assert.ok(plan.audio.every(a => a.role === 'sync'));
  assert.equal(plan.captions[0].text, '風車だ');
  const shot = plan.shots.find(s => s.kind === 'video'), cue = plan.audio[0];
  assert.equal(cue.at, shot.at); assert.equal(cue.from, shot.from); assert.equal(cue.to, shot.to);
  assert.equal(plan.captions[0].at, shot.at);
  assert.ok(plan.remori.every(c => !plan.captions.some(s => s.at < c.at + c.duration && s.at + s.duration > c.at)), '撮った動画の発話中はキャラクターの動作を重ねない');
  assert.ok(plan.remori.some(c => c.action === 'tie'));
});

test('物の名前が分からない素材も一緒に見る反応を持ち、未確認の場面絵や文章を作らない', () => {
  const photos = Array.from({ length: 7 }, (_, i) => ({ id: `unknown-${i}`, kind: 'photo' }));
  const unknown = { items: [], reading: { photos: { 'unknown-2': { sure: false, what: 'バスかもしれない' } } } };
  const plan = buildEditPlan({ book: unknown, media: photos });
  assert.ok(validEditPlan(plan));
  for (const photo of photos) assert.ok(plan.remori.some(c => c.mediaId === photo.id), `${photo.id}に見る・示す反応がある`);
  assert.ok(plan.remori.every(c => !c.activity && !c.line));
  assert.deepEqual(plan.texts, []);
  assert.equal(plan.quote.text, ''); assert.equal(plan.ending.text, '');
});

test('人物がいないと確かな写真だけ重ねを許可し、未知・人数矛盾・動画を守る', () => {
  const photos = [
    { sure: true, people: 0, what: '赤いバス' },
    { sure: true, what: '赤いバス' },
    { sure: true, people: 1, what: '両手を広げた少年' },
    { sure: true, people: 0, what: '両手を広げた少年' },
    { sure: true, people: 0, what: '赤いバス', label: '乗客' },
    { sure: true, people: 0, what: '赤いバス', detail: { what: '子どもの笑顔' } },
    { sure: false, people: 0, what: '赤いバス' },
  ];
  const safeMedia = photos.map((_, i) => ({ id: `safe-${i}`, kind: 'photo' }));
  safeMedia.push({ id: 'safe-video', kind: 'video', duration_sec: 2 });
  const material = { ...book, items: [item('quote', 'words', 'バスが見えた。', { source: 'owner', mediaId: 'safe-0' })], reading: {
    photos: Object.fromEntries(photos.map((value, i) => [`safe-${i}`, value])),
    clips: { 'safe-video': { sure: true, durationSec: 2, summary: '赤いバス', people: 0 } },
  } };
  const plan = buildEditPlan({ book: material, media: safeMedia, quote: 'バスが見えた。', raw: { shots: safeMedia.map(m => ({ mediaId: m.id, allowArtOverlap: true })) } });
  assert.ok(plan.shots.some(shot => shot.mediaId === 'safe-0' && shot.reflection));
  assert.ok(plan.shots.every(shot => shot.allowArtOverlap === (shot.mediaId === 'safe-0' && shot.kind === 'photo')));
  assert.ok(validEditPlan(plan));
  const retired = { ...material, items: [{ ...item('reading', 'scene', '赤いバス', { mediaId: 'safe-0' }), retired: true }] };
  assert.equal(buildEditPlan({ book: retired, media: safeMedia }).shots[0].allowArtOverlap, false);
  assert.equal(validEditPlan({ ...plan, shots: plan.shots.map(shot => ({ ...shot, allowArtOverlap: 'yes' })) }), false);
});

test('本人の一文は関連素材の帯だけ。未発言の吹き出し・仮説・語尾の切り捨ては描画へ渡さない', () => {
  const plan = buildEditPlan({ ...input, quote: 'どこにいても考え事する', keepQuote: '風車の音を覚えていたい', touches: [{ media_id: 'p1', remori_line: 'リフトの上でも考え事してた' }], insightLabel: '考え事が好きな人' });
  assert.ok(!JSON.stringify(plan).includes('リフト'));
  assert.ok(!JSON.stringify(plan).includes('考え事'));
  assert.equal(plan.insight, undefined); assert.equal(plan.ending.text, '');
  assert.ok(plan.shots.every(s => !s.caption), '最終確認へ選ばなかった会話文を字幕へ自動で足さない');
  assert.ok(plan.shots.every(s => s.kind !== 'paper'));
  assert.ok(plan.remori.every(c => !c.line));
  const wrongScene = { ...book, items: [...registration, item('global', 'words', 'どこにいても考え事する。', { source: 'owner' })] };
  assert.ok(buildEditPlan({ ...input, book: wrongScene }).shots.every(s => !s.caption));
});

test('静かな原音のRMSから12dB下へBGMを下げ、原音が終わってから戻す', () => {
  const plan = buildEditPlan(input), cue = plan.audio[0], duck = plan.music.ducks[0];
  assert.equal(duck.originalRmsDb, -43);
  assert.ok(20 * Math.log10(.65 * duck.volume) <= -55 + 1e-9);
  assert.ok(musicVolumeAt(plan, cue.at + 1) <= duck.volume + 1e-9);
  assert.ok(musicVolumeAt(plan, cue.at - .1) <= plan.music.volume);
  assert.equal(musicVolumeAt(plan, plan.duration), 0);
});

test('少数素材を30秒に水増しせず、単独動画を再生し直さない', () => {
  const singlePhoto = buildEditPlan({ book, media: [media[1]] });
  assert.equal(singlePhoto.duration, 4); assert.equal(singlePhoto.shots.length, 1, '無言の写真を複製せず、共通エンディングへ渡す'); assert.equal(singlePhoto.audio.length, 0);
  assert.ok(validEditPlan(singlePhoto)); assert.equal(inspectEditPlan(singlePhoto).textOnlySeconds, 0);
  const short = buildEditPlan({ book: { ...book, reading: { clips: { v: { durationSec: 1, hasAudio: true, sure: false } } } }, media: [{ ...media[0], duration_sec: 1 }] });
  assert.ok(validEditPlan(short)); assert.equal(short.audio.length, 1); assert.equal(short.audio[0].to, 1);
  assert.equal(short.shots.filter(s => s.kind === 'video').length, 1);
  assert.equal(short.shots.filter(s => s.kind === 'freeze').length, 1);
  assert.equal(short.duration, 5);
});

test('受け付けた30秒動画の末尾を採用し、20秒で切らず原音と同じ区間を渡す', () => {
  const clip = { ...book.reading.clips.v, durationSec: 30, best: { from: 26, to: 30 }, sharp_at: 28,
    moments: [{ from: 27, to: 30, sure: true, what: '船が岸に近づく', energy: 4 }] };
  const plan = buildEditPlan({ book: { ...book, reading: { ...book.reading, clips: { v: clip } } }, media: [{ ...media[0], duration_sec: 30 }] });
  const shot = plan.shots.find(s => s.kind === 'video'), original = plan.audio[0];
  assert.ok(shot.from > 20 && shot.to <= 30);
  assert.deepEqual([original.at, original.from, original.to], [shot.at, shot.from, shot.to]);
  assert.ok(validEditPlan(plan));
  const invalid = structuredClone(plan); invalid.shots[0].to = 30.1;
  assert.equal(validEditPlan(invalid), false, '受入上限を超える区間には広げない');
});

test('音声の重複・同期ずれ・タイムラインの穴は保存前に拒否する', () => {
  const plan = buildEditPlan(input);
  assert.equal(validEditPlan({ ...plan, shots: [null] }), false, '壊れたshotも例外にせず拒否する');
  assert.equal(validEditPlan({ ...plan, audio: [...plan.audio, plan.audio[0]] }), false);
  assert.equal(validEditPlan({ ...plan, audio: plan.audio.map(a => ({ ...a, from: a.from + .5 })) }), false);
  assert.equal(validEditPlan({ ...plan, shots: plan.shots.map((s, i) => ({ ...s, at: s.at + (i ? .5 : 0) })) }), false);
});

test('旧構成・保存済みv1を維持し、新v2は同じbuilderで署名URLだけを解決する', async () => {
  const legacy = { scenes: media.map(m => ({ media_id: m.id, caption: '' })), quote: '', keep_quote: '' };
  const memory = { title: '架空の思い出', place_name: '風車の町', start_date: '2026-11-01', end_date: '2026-11-02' };
  const signed = async path => `http://127.0.0.1/${path}`;
  const old = await buildVideoProps({ plan: legacy, memory, media }, signed); assert.equal(old.edit, undefined);
  const props = await buildVideoProps({ plan: { ...legacy, materials_version: 1, edit: buildEditPlan(input) }, memory, media, book }, signed);
  assert.ok(validEditPlan(props.edit)); assert.ok(props.edit.shots.every(s => s.src.startsWith('http://127.0.0.1/')));
  const photos = await buildVideoProps({ plan: { ...legacy, materials_version: 1 }, memory, media, book }, signed, { photosOnly: true });
  assert.ok(validEditPlan(photos.edit)); assert.equal(photos.edit.audio.length, 0);
  const v1 = { ...buildEditPlan(input), version: 1, duration: 30, music: undefined };
  const saved = await buildVideoProps({ plan: { ...legacy, materials_version: 1, edit: v1 }, memory, media, book }, signed);
  assert.equal(saved.edit.version, 1); assert.equal(saved.edit.duration, 30);
  await assert.rejects(buildVideoProps({ plan: { ...legacy, word_review: { state: 'pending' } }, memory, media }, signed));
});

test('写真20枚と長文でも、曲の長さを超えず全文を切って捏造しない', () => {
  for (const n of [1, 2, 10, 20]) {
    const many = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, kind: 'photo', storage_path: `p${i}.png` }));
    const long = '長'.repeat(120);
    const b = { ...book, items: [...registration, item('long', 'words', long, { source: 'owner' })] };
    const plan = buildEditPlan({ book: b, media: many, quote: long, keepQuote: long, raw: { shots: many.map(m => ({ mediaId: m.id, duration: 1e6 })) } });
    assert.ok(validEditPlan(plan)); assert.ok(plan.duration <= 90); assert.equal(plan.ending.text, '');
    assert.ok(plan.shots.filter(s => !plan.texts.some(t => t.at >= s.at && t.at < s.at + s.duration)).every(s => s.duration <= 4.5));
    assert.ok(plan.texts.every(t => t.duration >= [...t.text].length / 8), '読む時間は残し、短い分割で速く見せかけない');
    assert.equal(plan.texts.filter(t => t.kind === 'owner').map(t => t.text).join(''), long, '長い本人の原文も省略しない');
  }
});

test('最後の動画3秒でも21文字の残したい言葉を捨てず、別素材のquoteもその素材へ戻す', () => {
  const keep = 'あの日自分で見つけた色をずっと覚えていたい';
  assert.equal([...keep].length, 21);
  const b = { ...book, items: [...book.items, item('keep21', 'keep', keep, { source: 'owner' })] };
  const plan = buildEditPlan({ book: b, media: [media[1], { ...media[0], duration_sec: 3 }], peakMediaId: 'v', quote: input.quote, keepQuote: keep });
  assert.ok(validEditPlan(plan));
  assert.equal(plan.texts.filter(t => t.kind === 'keep').map(t => t.text).join(''), keep);
  assert.ok(plan.texts.filter(t => t.kind === 'owner').every(t => t.mediaId === 'p1'));
  assert.ok(plan.texts.every(t => t.duration >= [...t.text].length / 8));
  assert.equal(plan.audio.filter(a => a.mediaId === 'v').length, 1);
  assert.ok(plan.shots.some(s => s.kind === 'freeze'), '短い動画を繰り返さず、読む時間だけ写真のように残す');
});

test('結びを読める長さの動画でも、原音と画を保ったまま後続のアルバムへ言葉を分ける', () => {
  const b = { ...book, items: book.items.filter(i => i.kind !== 'sound') };
  for (const music of ['warm', 'none']) {
    const plan = buildEditPlan({ ...input, book: b, media: [media[1], media[0]], quote: '', peakMediaId: 'v',
      preferences: { pace: 'natural', length: 'auto', music } });
    assert.ok(validEditPlan(plan));
    const video = plan.shots.find(s => s.kind === 'video'), album = plan.shots.find(s => s.presentation === 'album');
    const ending = plan.texts.find(t => t.kind === 'keep');
    assert.ok(video.duration >= ending.duration && plan.captions.length === 0, '元動画へ結びを同居できた条件でも分ける');
    assert.equal(video.presentation, undefined, '原音が流れる元動画をアルバム表示へ置き換えない');
    assert.equal(album.kind, 'freeze'); assert.equal(album.reflection, 'keep');
    assert.equal(album.at, video.at + video.duration);
    assert.ok(ending.at >= album.at && ending.at + ending.duration <= album.at + album.duration + .04);
    assert.equal(ending.fullText, input.keepQuote);
    assert.equal(plan.audio.length, 1, '音楽なしでも元動画の音を一度だけ残す');
    const audio = plan.audio[0];
    assert.equal(audio.at, video.at); assert.equal(audio.from, video.from); assert.equal(audio.to, video.to);
    assert.ok(audio.at + audio.to - audio.from <= album.at + .04, 'アルバムへ切り替えた後に元動画の音を延ばさない');
    assert.deepEqual(inspectEditPlan(plan).syncErrors, []);
    assert.equal(plan.music === undefined, music === 'none');
  }
});

test('同じ写真で続く元場面とアルバムを一つの静止画表示へ結合しない', () => {
  const plan = buildEditPlan({ ...input, media: media.slice(1), quote: '' });
  const album = plan.shots.find(s => s.presentation === 'album');
  const original = plan.shots[plan.shots.indexOf(album) - 1];
  assert.equal(original.kind, 'photo'); assert.equal(original.mediaId, album.mediaId);
  assert.equal(original.at + original.duration, album.at);
  const runs = visualShots(plan.shots);
  const originalRun = runs.find(s => s.at === original.at), albumRun = runs.find(s => s.at === album.at);
  assert.equal(originalRun.presentation, undefined); assert.equal(originalRun.duration, original.duration);
  assert.equal(albumRun?.presentation, 'album', '同じmediaIdでも、締めはMemoryAlbumへ切り替わる');
});

test('yesした同じ見出しを短く動画へ戻し、全文は記録に残す。未確認・否定後は復活しない', () => {
  const sentence = '自分で見つけた小さな違いを、誰かと分け合いたいのかもしれない。';
  for (const insightConfirmed of [false, undefined]) {
    const p = buildEditPlan({ ...input, insightConfirmed, insightLabel: '小さな違い', insightSentence: sentence });
    assert.equal(p.insight, undefined); assert.ok(!p.texts.some(t => t.kind === 'insight'));
  }
  const p = buildEditPlan({ ...input, insightConfirmed: true, insightLabel: '小さな違い', insightSentence: sentence });
  assert.ok(validEditPlan(p)); assert.equal(p.insight.text, sentence);
  assert.equal(p.texts.filter(t => t.kind === 'insight').map(t => t.text).join(''), '小さな違い');
  assert.ok(p.insight.duration <= 4); assert.equal(p.insight.displayText, '小さな違い');
  assert.equal(p.ending.text, input.keepQuote);
  assert.ok(p.texts.filter(t => t.kind === 'keep')[0].at > p.insight.at);
});

test('ページ送りは原文を1文字も失わず、20素材・長い3文も90秒以内で読む時間を保つ', () => {
  const quote = '小さな違いを自分で見つけた。'.repeat(4).slice(0, 120), keep = '覚えていたい。'.repeat(6), insight = 'いっしょに見つけることを大切にしているのかも。'.repeat(2);
  assert.equal(wordPages(quote).join(''), quote);
  const many = Array.from({ length: 20 }, (_, i) => ({ id: `many${i}`, kind: 'photo', storage_path: `${i}.png` }));
  const b = { ...book, items: [...registration, item('q', 'words', quote, { source: 'owner', mediaId: 'many2' }), item('k', 'keep', keep, { source: 'owner' })] };
  const p = buildEditPlan({ book: b, media: many, quote, keepQuote: keep, insightConfirmed: true, insightSentence: insight, insightLabel: '見つける時間' });
  assert.ok(validEditPlan(p), JSON.stringify(inspectEditPlan(p))); assert.ok(p.duration <= 90);
  for (const [kind, text] of [['owner', quote], ['keep', keep], ['insight', '見つける時間']]) assert.equal(p.texts.filter(t => t.kind === kind).map(t => t.text).join(''), text);
  assert.equal(p.insight.text, insight);
  assert.equal(validEditPlan({ ...p, texts: p.texts.slice(1) }), false, '途中のページ欠落を保存しない');
});

test('信頼できる動き区間・活発さ・色を編集判断へ使い、未知の座標や気持ちにしない', () => {
  const b = { ...book, reading: { ...book.reading, clips: { v: { ...book.reading.clips.v, best: { from: 0, to: 8 }, moments: [{ from: 5, to: 7, energy: 5, sure: true }], label: '回る風車' } } } };
  const p = buildEditPlan({ book: b, media, peakMediaId: 'v' });
  const shot = p.shots.find(s => s.kind === 'video');
  assert.ok(shot.from > 0); assert.equal(shot.readingBasis.moment.from, 5); assert.equal(shot.readingLabel, '回る風車');
  assert.equal(p.music.volume, .55); assert.ok(p.music.ducks[0].volume <= .045);
});

test('本人が最終確認で直した否定文と、訂正前の通常字幕を同時に出さない', () => {
  const b = { ...book, items: [...registration, item('old', 'words', 'Go again.', { mediaId: 'p1', source: 'owner' }), item('review:quote', 'words', 'Never go again.', { mediaId: 'p1', source: 'owner' })] };
  const p = buildEditPlan({ book: b, media: media.slice(1), quote: 'Never go again.' });
  assert.ok(validEditPlan(p)); assert.ok(p.shots.every(s => !s.caption));
  assert.equal(p.texts.map(t => t.text).join(''), 'Never go again.');
});

test('1枚の言葉2つは無言カットを増やさず、確認と結びの文章は最後にまとめる', () => {
  const p = buildEditPlan({ ...input, media: [media[1]], peakMediaId: 'p1' });
  assert.ok(validEditPlan(p));
  assert.equal(p.shots.length, 3, '冒頭、引用、結びの3カット。引用と結びの間へ無言の同じ写真を挟まない');
  assert.equal(p.remori[0].action, 'guide'); assert.equal(p.remori.at(-1).action, 'tie');
  assert.equal(p.texts.map(t => t.text).join(''), input.quote + input.keepQuote);
  const files = ['p1', 'p2', 'p3'].map(id => ({ ...media[1], id }));
  const r = buildEditPlan({ ...input, media: files, peakMediaId: 'p1', insightConfirmed: true, insightSentence: 'いっしょに見つける時間を覚えていたいのかもしれない。'.repeat(2) });
  assert.ok(validEditPlan(r));
  assert.deepEqual([...new Set(r.texts.filter(t => t.kind === 'insight').map(t => t.mediaId))], ['p1']);
  assert.deepEqual(inspectEditPlan(r).revisitedMedia, []);
  assert.equal(r.texts.at(-1).kind, 'keep'); assert.equal(r.texts.at(-1).mediaId, 'p1');
});

test('33字の本人原文は1ページで残し、続く見出し・結びの間も文字を点滅させない', () => {
  const quote = '最初は気づかなかったんだけど、この赤い丸を自分で見つけたんだよね。';
  const b = { ...book, items: [...book.items, item('review:q', 'words', quote, { source: 'owner', mediaId: 'p3' })] };
  const p = buildEditPlan({ ...input, book: b, quote, insightConfirmed: true, insightLabel: '小さな違い', insightSentence: '小さな違いを見つけるのかも。' });
  assert.ok(validEditPlan(p));
  assert.equal(p.texts.filter(t => t.kind === 'owner').length, 1);
  assert.equal(p.quote.text, quote);
  for (let i = 1; i < p.texts.length; i++) assert.ok(Math.abs(p.texts[i - 1].at + p.texts[i - 1].duration - p.texts[i].at) < .04);
  assert.equal(p.texts.at(-1).at + p.texts.at(-1).duration, p.duration);
  assert.deepEqual(inspectEditPlan(p).revisitedMedia, []);
});

test('製品上限の3動画と17写真、句読点あり/なしの全文でも90秒以内', () => {
  for (const unit of ['あ'.repeat(15), 'あ'.repeat(14) + '。']) {
    const quote = unit.repeat(8), keepQuote = unit.repeat(4), insightSentence = unit.repeat(8);
    const files = Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, kind: i < 3 ? 'video' : 'photo', duration_sec: 8 }));
    const reading = { clips: Object.fromEntries(files.slice(0, 3).map(m => [m.id, { sure: true, hasAudio: true, best: { from: 0, to: 8 }, durationSec: 8 }])), photos: {} };
    const b = { ...book, reading, items: [...registration, item('q', 'words', quote, { source: 'owner', mediaId: 'm0' }), item('k', 'keep', keepQuote, { source: 'owner' }), ...files.slice(0, 3).map(m => item(`sound:${m.id}`, 'sound', `sound-${m.id}`, { mediaId: m.id, source: 'reading', from: 1, to: 2 }))] };
    const p = buildEditPlan({ book: b, media: files, quote, keepQuote, insightConfirmed: true, insightSentence });
    assert.ok(validEditPlan(p), `${p.duration}s ${p.texts.length} pages`); assert.ok(p.duration <= 90);
    assert.equal(p.texts.filter(t => t.kind === 'owner').map(t => t.text).join(''), quote);
    assert.deepEqual(inspectEditPlan(p).syncErrors, []);
    for (const shot of p.shots.filter(s => s.kind === 'video')) {
      const caption = p.captions.find(c => c.text === `sound-${shot.mediaId}`);
      if (shot.to < 2) assert.equal(caption, undefined, '尺を縮めて欠けた声の字幕は表示しない');
      else assert.equal(caption?.at, shot.at + 1, '文字ページ追加後も声の字幕はその原音の時刻');
    }
  }
  assert.throws(() => buildEditPlan({ book, media: Array.from({ length: 4 }, (_, i) => ({ id: String(i), kind: 'video' })) }), /3本まで/);
});

test('本人が確認し直した動画の声を、旧読取ではなく同期した字幕に使う', () => {
  const b = { ...book, items: [...book.items.map(i => i.id === 'sound' ? { ...i, supersededBy: 'sound:confirmed' } : i), item('sound:confirmed', 'sound', '風車だったね', { mediaId: 'v', source: 'owner', confirms: 'sound', from: 1, to: 2 })] };
  const p = buildEditPlan({ ...input, book: b });
  assert.equal(p.captions[0].text, '風車だったね'); assert.ok(!p.captions.some(c => c.text === '風車だ'));
});

test('改修前の実コンパイラが書いたv1 JSONを、時刻・音・仮説を変えず読み込む', async () => {
  const saved = JSON.parse(readFileSync(new URL('./fixtures/edit-plan-v1.json', import.meta.url), 'utf8'));
  assert.ok(validEditPlan(saved)); assert.equal(saved.version, 1);
  const files = [{ id: 'v', kind: 'video', duration_sec: 8, storage_path: 'v.mp4' }, { id: 'p', kind: 'photo', storage_path: 'p.png' }];
  const result = await buildVideoProps({ plan: { materials_version: 1, scenes: files.map(m => ({ media_id: m.id })), edit: saved }, media: files, memory: { title: '架空の思い出' } }, async path => `http://127.0.0.1/${path}`);
  assert.equal(result.edit.duration, saved.duration);
  assert.deepEqual(result.edit.audio.map(({ src, ...cue }) => cue), saved.audio);
  assert.deepEqual(result.edit.insight, saved.insight);
  assert.deepEqual(result.edit.shots.map(({ src, dateLabel, ...shot }) => shot), saved.shots);
});

test('本人のページ送りは乗れて・あるのかなを分断せず、語尾も原文のまま残す', () => {
  const text = 'ずっと見ていたものに実際に乗れて、空の色を覚えている。';
  const pages = wordPages(text);
  assert.equal(pages.join(''), text); assert.ok(pages.length > 1);
  assert.ok(pages.some(page => page.includes('乗れて')));
  const wonder = '赤い丸以外にも面白い形があるのかなと思って、もう一度見たんだよね。';
  assert.equal(wordPages(wonder).join(''), wonder);
  assert.ok(wordPages(wonder).some(page => page.includes('あるのかな')));
});

test('任意のテンポと長さは実際の尺へ届き、本人の言葉も原音の速さも変えない', () => {
  const plans = [['brisk', 'short'], ['natural', 'auto'], ['gentle', 'full']].map(([pace, length]) => buildEditPlan({ ...input, preferences: { pace, length } }));
  assert.ok(plans[0].duration < plans[1].duration); assert.ok(plans[1].duration < plans[2].duration);
  for (const plan of plans) {
    assert.ok(validEditPlan(plan)); assert.equal(plan.quote.text, input.quote); assert.equal(plan.ending.text, input.keepQuote);
    assert.deepEqual(inspectEditPlan(plan).syncErrors, []); assert.deepEqual(inspectEditPlan(plan).repeatedSourceIntervals, []);
  }
  assert.deepEqual(buildEditPlan({ ...input, preferences: { pace: 'unknown' } }).preferences, { pace: 'natural', length: 'auto' });
});

test('会話で後から選んだ場面を山場の手前で強調し、最初の山場と原音は保つ', () => {
  const b = { ...book, items: [...book.items, item('pick:first', 'peak', '[[photo:2]]', { source: 'owner', mediaId: 'p1' }), item('pick:later', 'peak', '[[photo:1]]', { source: 'owner', mediaId: 'v' })] };
  const p = buildEditPlan({ ...input, book: b });
  const later = p.shots.find(s => s.kind === 'video' && s.mediaId === 'v'), peak = p.shots.find(s => s.peak && !s.reflection);
  assert.ok(validEditPlan(p)); assert.equal(peak.mediaId, 'p1'); assert.equal(later.emphasis, true);
  assert.ok(later.selectionIds.includes('pick:later')); assert.ok(later.at < peak.at);
  assert.ok(!p.remori.some(cue => cue.at === later.at), '選んだ動画の発話を、キャラクターの動きで遮らない');
  assert.deepEqual(inspectEditPlan(p).repeatedSourceIntervals, []);
});
