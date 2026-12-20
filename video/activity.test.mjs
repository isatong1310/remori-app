import test from 'node:test';
import assert from 'node:assert/strict';
import { activities, activityForMedia } from './activity.mjs';
import { buildEditPlan, validEditPlan } from './edit-plan.mjs';

const owner = (text, extra = {}) => ({ id: 'answer:4', source: 'owner', kind: 'scene', text, sure: true, mediaId: 'p1', uses: { video: ['scene'], self: [] }, ...extra });
const book = items => ({ version: 1, memoryId: 'fictional', items, askedQuestionIds: [] });

test('同じ素材に本人が語った行動を、根拠付きの動作にする', () => {
  for (const [text, activity] of [['私はバスに乗った。', 'bus'], ['帰りは電車で帰った。', 'train'], ['海沿いを歩いたんだよね。', 'walk'], ['友だちと写真を撮りました。', 'photo'], ['カレーを食べた。', 'meal']]) {
    assert.deepEqual(activityForMedia(book([owner(text)]), 'p1'), { activity, mediaId: 'p1', evidenceId: 'answer:4' });
  }
  assert.equal(activityForMedia(book([owner('バスに乗った。', { kind: 'peak', questionId: 'pick' })]), 'p1')?.activity, 'bus', '写真を選ぶときに添えた本文も行動の根拠になる');
  assert.equal(activityForMedia(book([owner('[[photo:1]]', { kind: 'peak', questionId: 'pick' })]), 'p1'), null, '写真だけを選んだことを行動へ変えない');
});

test('名詞・希望・否定・第三者・訂正・読み取りから本人の行動を創作しない', () => {
  for (const text of ['バスの写真。', 'バスに乗りたかった。', 'バスに乗ったかもしれない。', 'バスには乗らなかった。', 'バスに乗った？', 'バスに乗ったと思う。', '「バスに乗った」と聞いた。', '友だちがバスに乗った。', '太郎はバスに乗った。', '私は太郎がバスに乗ったのを見た。', 'バスに乗った友だちを撮った。', '次はバスに乗る。', 'バスじゃなく電車に乗った。', '夢でバスに乗った。', '写真を撮ったことにした。', 'カレーを食べたふりをした。']) {
    assert.equal(activityForMedia(book([owner(text)]), 'p1'), null, text);
  }
  for (const extra of [{ source: 'reading' }, { sure: false }, { retired: true }, { supersededBy: 'correction' }, { mediaId: 'p2' }, { kind: 'sound', confirms: 'speech' }]) {
    assert.equal(activityForMedia(book([owner('バスに乗った。', extra)]), 'p1'), null);
  }
  for (const text of ['友だちだけバスに乗った。', '太郎だけバスに乗った。', '友だち、バスに乗った。', '太郎、バスに乗った。']) {
    assert.equal(activityForMedia(book([owner(text)]), 'p1'), null, text);
  }
  for (const text of ['バスには乗らなかった。', '違う、乗ってない。', '車で帰った。']) {
    assert.equal(activityForMedia(book([owner('バスに乗った。'), owner(text, { id: 'answer:6' })]), 'p1'), null, '失効処理前でも最新の説明より古い行動を優先しない');
  }
});

test('訂正済み原文を捨て、絵だけの場面へ周期的な浮遊を付けない', () => {
  const materials = book([owner('バスに乗った。', { supersededBy: 'answer:6' }), owner('電車に乗った。', { id: 'answer:6' })]);
  const media = Array.from({ length: 9 }, (_, i) => ({ id: `p${i + 1}`, kind: 'photo' }));
  const plan = buildEditPlan({ book: materials, media });
  const activity = plan.remori.find(c => c.activity);
  assert.equal(activity.activity, 'train');
  assert.equal(activity.evidenceId, 'answer:6');
  assert.deepEqual([...new Set(plan.remori.filter(c => c.activity).map(c => c.activity))], ['train'], '根拠のない場面の行動を作らない');
  assert.ok(validEditPlan(plan));
  for (const change of [{ activity: 'fly' }, { evidenceId: '' }, { mediaId: 'p9' }]) {
    assert.equal(validEditPlan({ ...plan, remori: [{ ...activity, ...change }] }), false);
  }
});

const observations = {
  bus: '道路に青いバスが停まっている', train: 'ホームに列車が停車している', walk: '木々の間の遊歩道',
  photo: '三脚に固定されたカメラ', meal: '食卓にカレーが並ぶ', telescope: '窓辺に望遠鏡が置かれている',
  sleep: '白いベッドと枕', study: '机に開いた教科書とノート', bicycle: '赤い自転車が道路脇にある',
  car: '黄色い乗用車が走る', boat: '川に白いボート', airplane: '飛行機が滑走路にある',
  coffee: 'コーヒーの入ったカップ', cook: '台所にフライパンと包丁', read: '本棚に色とりどりの本',
  music: '舞台にピアノ', paint: 'キャンバスと絵の具', picnic: '芝生にレジャーシートと籠',
  hike: '岩場を登る登山道', camp: 'テントのそばに焚き火', fish: '水辺に釣り竿', swim: '青いプール',
  surf: '砂に立てたサーフボード', ski: '雪の上にスキー板', skate: '氷上にスケート靴',
  run: '競技場の赤いトラック', umbrella: '窓の外に傘と雨粒', flower: '花壇にチューリップ',
  garden: '石灯籠と庭園', star: '夜空に星座', fireworks: '夜空に広がる花火',
  shopping: '商店に並ぶ品物', museum: '美術館の展示室', temple: '赤い鳥居と石段',
  tunnel: '光のトンネル', beach: '波打ち際と白い砂浜',
};
const visualBook = (reading, items = []) => ({ ...book(items), reading: { photos: {}, clips: {}, ...reading } });

test('36の確かな観察対象を、本人の行動を断定しない絵の反応へ渡す', () => {
  assert.equal(activities.length, 36);
  assert.deepEqual(new Set(Object.keys(observations)), new Set(activities));
  for (const [activity, what] of Object.entries(observations)) {
    const b = visualBook({ photos: { p1: { sure: true, what } } });
    const before = JSON.stringify(b);
    const result = activityForMedia(b, 'p1');
    assert.equal(result?.activity, activity, what);
    assert.match(result.evidenceId, /^reading:photo:p1:/u);
    assert.deepEqual(Object.keys(result).sort(), ['activity', 'evidenceId', 'mediaId']);
    assert.equal(JSON.stringify(b), before, '読み取りを本人の発言や確信へ書き換えない');
  }
});

test('不確か・否定された見た目や、名前だけ似た別の物へ反応しない', () => {
  for (const photo of [
    { sure: false, what: 'バス' }, { sure: true, what: 'バスかもしれない', label: 'バス' },
    { sure: true, what: 'バスではない建物', label: 'バス' }, { sure: true, what: 'バス停' },
    { sure: true, what: 'バスがない道路' }, { sure: true, what: 'No bus on the road' },
    { sure: true, what: 'バスタブ' }, { sure: true, what: 'バスケットボール' },
    { sure: true, what: 'パンダ' },
  ]) assert.equal(activityForMedia(visualBook({ photos: { p1: photo } }), 'p1'), null, photo.what);
  assert.equal(activityForMedia(visualBook({ photos: { other: { sure: true, what: 'バス' } } }), 'p1'), null);
  for (const change of [{ retired: true }, { supersededBy: 'corrected' }, { sure: false }]) {
    const b = visualBook({ photos: { p1: { sure: true, what: 'バス', label: 'バス' } } },
      [{ ...owner('バス'), source: 'reading', ...change }]);
    assert.equal(activityForMedia(b, 'p1'), null, '本人が訂正した読み取りを残ったlabelから復活させない');
  }
});

test('門・水辺・ドームは用途や行動を推測せず、その景色への絵の反応につなぐ', () => {
  const scenes = [
    ['門のある入口', 'walk'], ['大きな石の門', 'walk'], ['建物へ続く石畳の路地', 'walk'], ['A stone entrance gate', 'walk'],
    ['夜の水辺に光が映っている', 'photo'], ['明かりが反射する水面', 'photo'], ['運河沿いの夜景', 'photo'], ['金色のドームの建物', 'photo'], ['レンガの建物', 'photo'], ['夕焼けと山並み', 'photo'], ['A golden dome above the waterfront', 'photo'],
  ];
  for (const [what, activity] of scenes) {
    const b = visualBook({ photos: { p1: { sure: true, what, label: what.length <= 16 ? what : '' } } });
    assert.equal(activityForMedia(b, 'p1')?.activity, activity, what);
    const plan = buildEditPlan({ book: b, media: [{ id: 'p1', kind: 'photo' }] });
    assert.ok(plan.remori.some(cue => cue.activity === activity), what);
    assert.equal(plan.quote.text, '');
    assert.equal(plan.ending.text, '');
    assert.deepEqual(plan.texts, [], '景色への絵の反応を、本人の発言へ変換しない');
    assert.equal(plan.insight, undefined);
    assert.ok(validEditPlan(plan));
  }
  const domed = buildEditPlan({ book: visualBook({ photos: { p1: { sure: true, what: '金色のドームの建物', label: '金色のドーム' } } }), media: [{ id: 'p1', kind: 'photo' }] });
  assert.equal(domed.shots[0].readingLabel, '金色のドーム');
  assert.ok(!/寺院|神社|モスク|乗った|歩いた|撮った/u.test(JSON.stringify(domed)), '建物の用途や本人の行動の文章を足さない');
});

test('景色の共通反応より、確かに写った具体的な対象を先に選ぶ', () => {
  for (const [what, activity] of [
    ['建物の入口の前に青いバス', 'bus'], ['水面にボートが浮かぶ', 'boat'], ['夜景の上に花火が広がる', 'fireworks'],
    ['金色のドームの前に花壇とチューリップ', 'flower'], ['門の先に赤い鳥居', 'temple'], ['橋の横に光のトンネル', 'tunnel'],
  ]) assert.equal(activityForMedia(visualBook({ photos: { p1: { sure: true, what } } }), 'p1')?.activity, activity, what);
});

test('景色への反応も不明・否定・訂正を越えず、原文の名詞だけから作らない', () => {
  for (const photo of [
    { sure: false, what: '金色のドーム' }, { sure: true, what: '門のように見える', label: '入口' },
    { sure: true, what: '水辺かもしれない', label: '夜の水辺' }, { sure: true, what: '建物が見えない', label: '建物' },
    { sure: true, what: '入口がない壁' }, { sure: true, what: 'No dome in the picture' }, { sure: true, what: '専門の説明' },
  ]) assert.equal(activityForMedia(visualBook({ photos: { p1: photo } }), 'p1'), null, photo.what);
  for (const what of ['門のある入口', '夜の水辺', '金色のドーム']) {
    assert.equal(activityForMedia(book([owner(what)]), 'p1'), null, '本人が言った名詞だけを視覚の確信にしない');
    const retired = { ...owner(what), source: 'reading', retired: true };
    assert.equal(activityForMedia(visualBook({ photos: { p1: { sure: true, what, label: what } } }, [retired]), 'p1'), null);
  }
});

test('映像の採用区間で確かに見えた対象へ反応し、別時刻や原音の言葉を流用しない', () => {
  const clip = { sure: true, summary: 'バスとベッド', label: 'バス', moments: [
    { from: 0, to: 2, what: 'バスが通る', sure: true }, { from: 3, to: 5, what: 'ベッドが写る', sure: true },
    { from: 5, to: 6, what: '望遠鏡', sure: false },
  ], speech: [{ from: 6, to: 8, text: 'バスに乗ったね', sure: true }] };
  const b = visualBook({ clips: { v1: clip } });
  assert.equal(activityForMedia(b, 'v1', { from: 0, to: 1 })?.activity, 'bus');
  assert.equal(activityForMedia(b, 'v1', { from: 3, to: 4 })?.activity, 'sleep');
  assert.equal(activityForMedia(b, 'v1', { from: 5, to: 6 }), null);
  assert.equal(activityForMedia(b, 'v1', { from: 6, to: 8 }), null);
  assert.equal(activityForMedia(visualBook({ clips: { v1: { ...clip, sure: false } } }), 'v1'), null);
  const scenery = visualBook({ clips: { v1: { sure: true, summary: '入口と夜の水辺', moments: [
    { from: 0, to: 2, sure: true, what: '門のある入口' }, { from: 2, to: 4, sure: true, what: '夜の水辺' },
  ] } } });
  assert.equal(activityForMedia(scenery, 'v1', { from: 0, to: 2 })?.activity, 'walk');
  assert.equal(activityForMedia(scenery, 'v1', { from: 2, to: 4 })?.activity, 'photo');
  assert.equal(activityForMedia(scenery, 'v1', { from: 4, to: 6 }), null, '全体要約から別の時間の景色を持ち込まない');
});

test('バスの写真には絵で反応し、乗っていない本人の原文は否定のまま残す', () => {
  const words = 'バスには乗らなかった。';
  const b = visualBook({ photos: { p1: { sure: true, what: '青いバス', label: 'バス' } } }, [owner(words)]);
  const plan = buildEditPlan({ book: b, media: [{ id: 'p1', kind: 'photo' }], quote: words });
  assert.ok(plan.remori.some(c => c.activity === 'bus'));
  assert.equal(plan.quote.text, words);
  assert.ok(plan.texts.every(t => t.fullText === words));
  assert.equal(plan.insight, undefined);
  assert.ok(!JSON.stringify(plan.texts).includes('乗ったね'));
});

test('同じ場面絵は最大2回で連続させず、通常REMORIを挟んでも連続扱いを解かない', () => {
  const descriptions = ['バス', 'バス', '丸い図形', 'バス', '電車', 'バス', '電車', 'バス', '飛行機', '電車'];
  const media = descriptions.map((_, i) => ({ id: `p${i}`, kind: 'photo' }));
  const b = visualBook({ photos: Object.fromEntries(descriptions.map((what, i) => [`p${i}`, { what, sure: true }])) });
  const plan = buildEditPlan({ book: b, media, raw: { shots: media.map(m => ({ mediaId: m.id, activity: 'bus' })), remori: media.map(m => ({ mediaId: m.id, activity: 'bus' })) } });
  assert.deepEqual(plan.remori.filter(cue => cue.activity).map(cue => [cue.mediaId, cue.activity]), [
    ['p0', 'bus'], ['p4', 'train'], ['p5', 'bus'], ['p6', 'train'], ['p8', 'airplane'],
  ]);
  assert.ok(validEditPlan(plan));
  assert.equal(plan.texts.length, 0);
  assert.ok(plan.remori.every(cue => !cue.line), '数合わせの本人の言葉を作らない');
  const excessive = structuredClone(plan);
  const shot = excessive.shots.find(s => s.mediaId === 'p7');
  excessive.remori.find(cue => cue.mediaId === 'p7').activity = 'bus';
  excessive.remori.find(cue => cue.mediaId === 'p7').evidenceId = activityForMedia(b, shot.mediaId).evidenceId;
  assert.equal(validEditPlan(excessive), false, '保存経路にも最大回数の制約を置く');
  const consecutive = structuredClone(plan);
  Object.assign(consecutive.remori.find(cue => cue.mediaId === 'p1'), activityForMedia(b, 'p1'));
  assert.equal(validEditPlan(consecutive), false, '2回以内でも連続する同じ絵は受け付けない');
  const hidden = structuredClone(plan);
  const first = hidden.remori.find(cue => cue.activity === 'bus');
  Object.assign(hidden.remori.find(cue => cue.activity === 'train'), { at: first.at, duration: first.duration, mediaId: first.mediaId });
  assert.equal(validEditPlan(hidden), false, '同時刻に隠れた別の絵を置いて、バスの連続扱いを解かない');
});

test('景色へのカメラ代用は一度にとどめ、同じ素材の確かな別対象を優先する', () => {
  const descriptions = ['夜の水辺', 'バス', '金色のドーム', '電車', '運河沿いの夜景', 'カメラで撮影した花壇とチューリップ', '花壇とバス', 'バス'];
  const media = descriptions.map((_, i) => ({ id: `p${i}`, kind: 'photo' }));
  const b = visualBook({ photos: Object.fromEntries(descriptions.map((what, i) => [`p${i}`, { what, sure: true }])) });
  const plan = buildEditPlan({ book: b, media });
  assert.equal(plan.remori.filter(cue => cue.activity === 'photo').length, 1);
  assert.equal(plan.remori.find(cue => cue.mediaId === 'p5').activity, 'flower', '撮影という語より写っている花を優先');
  assert.equal(plan.remori.find(cue => cue.mediaId === 'p6').activity, 'bus');
  assert.equal(plan.remori.find(cue => cue.mediaId === 'p7').activity, undefined, 'バスしか確かでない素材に別の道具を作らない');
  const alternatives = visualBook({ photos: { p0: { what: 'バス', sure: true }, p1: { what: 'バスと花壇とチューリップ', sure: true } } });
  const alternate = buildEditPlan({ book: alternatives, media: media.slice(0, 2) });
  assert.deepEqual(alternate.remori.filter(cue => cue.activity).map(cue => cue.activity), ['bus', 'flower']);
  assert.ok(validEditPlan(plan));
  assert.ok(validEditPlan(alternate));
});
