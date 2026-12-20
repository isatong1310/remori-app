import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { activities } from './activity.mjs';
import { SCENE_SOUND_GAIN, sceneSoundCues, sceneSoundVolumeAt } from './scene-sounds.mjs';
import { sceneSoundLibrary } from './scene-sound-library.mjs';

const library = Object.fromEntries(activities.map(activity => [activity, {
  anchorProgress: activity === 'photo' ? .49 : .5,
  takes: [0, 1].map(index => ({ file: `sounds/scenes/${activity}${index ? '-alt' : ''}.wav`,
    seconds: index ? 2.8 : 3.2, hitAt: 1.1, sourceId: `${activity}:take${index}`, sourcePeak: .35 })),
}]));
const files = activities.flatMap(activity => [{ name: `remori/scenes/${activity}.png`, sizeInBytes: 100 },
  ...library[activity].takes.map(take => ({ name: take.file, sizeInBytes: 100 }))]);
const cue = (activity, at = 0, duration = 4) => ({ activity, at, duration, mediaId: 'photo', evidenceId: 'reading:photo:photo:123', mood: 'normal', action: 'guide' });
const edit = remori => ({ duration: 20, remori, audio: [], captions: [] });
const plan = (value, onlyCue, sounds = library, assets = files) => sceneSoundCues(value, assets, onlyCue, sounds);

test('旧形式の結ぶ音も、アプリと同じ新しい音源を使う', () => {
  const movie = readFileSync(new URL('./public/sounds/bind.wav', import.meta.url));
  const app = readFileSync(new URL('../mobile/assets/sounds/bind.wav', import.meta.url));
  assert.deepEqual(movie, app);
  const manifest = JSON.parse(readFileSync(new URL('../mobile/assets/sounds/manifest.json', import.meta.url), 'utf8'));
  const source = manifest.find(row => row.file === 'bind.wav');
  assert.equal(createHash('sha256').update(movie).digest('hex'), source.sha256);
  assert.ok(source.sources.every(row => row.license === 'CC0-1.0'));
});

function pcm(wav) {
  assert.equal(wav.subarray(0, 4).toString(), 'RIFF');
  assert.equal(wav.subarray(8, 12).toString(), 'WAVE');
  let format, data;
  for (let offset = 12; offset + 8 <= wav.length;) {
    const size = wav.readUInt32LE(offset + 4), kind = wav.subarray(offset, offset + 4).toString();
    assert.ok(offset + 8 + size <= wav.length, 'WAVのデータが途中で切れていない');
    if (kind === 'fmt ') format = wav.subarray(offset + 8, offset + 8 + size);
    if (kind === 'data') data = wav.subarray(offset + 8, offset + 8 + size);
    offset += 8 + size + (size % 2);
  }
  assert.ok(format && data);
  assert.equal(format.readUInt16LE(0), 1, 'PCM');
  assert.equal(format.readUInt16LE(14), 16);
  const channels = format.readUInt16LE(2), rate = format.readUInt32LE(4);
  let peak = 0;
  for (let i = 0; i < data.length; i += 2) peak = Math.max(peak, Math.abs(data.readInt16LE(i) / 32768));
  return { seconds: data.length / channels / 2 / rate, peak, data };
}

test('36場面に別takeの実音源が揃い、実際の長さとピークが再生メタデータに一致する', () => {
  assert.deepEqual(Object.keys(sceneSoundLibrary).sort(), [...activities].sort());
  for (const activity of activities) {
    const entry = sceneSoundLibrary[activity];
    assert.ok(entry.anchorProgress >= 0 && entry.anchorProgress <= 1, activity);
    assert.ok(entry.takes.length >= 2, activity);
    const hashes = new Set(), sources = new Set();
    for (const take of entry.takes) {
      const wav = readFileSync(new URL(`./public/${take.file}`, import.meta.url));
      const actual = pcm(wav);
      assert.ok(Math.abs(actual.seconds - take.seconds) < .001, `${activity}:尺`);
      assert.ok(actual.peak > .01 && actual.peak <= take.sourcePeak + 1 / 32768, `${activity}:上限`);
      assert.ok(take.sourcePeak > 0 && take.sourcePeak <= 1);
      assert.ok(take.hitAt >= 0 && take.hitAt < take.seconds);
      assert.ok(take.sourceId.trim());
      hashes.add(createHash('sha256').update(actual.data).digest('hex'));
      sources.add(take.sourceId);
    }
    assert.equal(hashes.size, entry.takes.length, `${activity}:同じ音の名前だけを変えない`);
    assert.equal(sources.size, entry.takes.length, `${activity}:別の録音箇所を選ぶ`);
  }
});

test('短い場面でも録音は等速で、主動作が絵の進行率に一致し、音を次の場面へ漏らさない', () => {
  for (const activity of activities) for (const duration of [.5, 1.5, 2, 3, 5]) {
    const chosen = cue(activity, 4, duration), [sound] = plan(edit([chosen]));
    assert.ok(sound, `${activity}:${duration}`);
    assert.equal(sound.playbackRate, 1);
    assert.ok(Math.abs(sound.at + library[activity].takes[0].hitAt - sound.trimBefore - sound.hitAt) < 1e-8);
    assert.equal(sound.hitAt, chosen.at + duration * library[activity].anchorProgress);
    assert.ok(sound.at >= chosen.at && sound.at + sound.duration <= chosen.at + duration + 1e-8);
    assert.ok(sound.trimBefore >= 0 && sound.trimBefore + sound.duration <= sound.sourceSeconds + 1e-8);
  }
});

test('実書出しで失われたstar-altの先頭打点を保ち、フレーム丸めで小さな打音を消さない', () => {
  const entry = sceneSoundLibrary.star, take = entry.takes[1], fps = 30;
  const sound = { activity: 'star', file: take.file, sourceId: take.sourceId,
    at: 262.470979, duration: take.seconds, sourceSeconds: take.seconds,
    sourcePeak: take.sourcePeak, trimBefore: 0, hitAt: 262.470979 + take.hitAt, playbackRate: 1 };
  const start = Math.round(sound.at * fps) / fps, base = edit([]);
  assert.ok(start < sound.at, '再現条件: 描画開始が理論時刻より前へ丸められる');
  assert.ok(take.hitAt < 1 / fps, '打点が最初の1フレーム内にある');
  const expected = Math.min(SCENE_SOUND_GAIN, .098 / take.sourcePeak);
  assert.equal(sceneSoundVolumeAt(base, sound, start, fps), expected, '先頭frameを丸ごと消音しない');
  assert.equal(sceneSoundVolumeAt(base, sound, start + take.hitAt, fps), expected, '音源自体のattackをそのまま通す');
  assert.equal(sceneSoundVolumeAt(base, sound, start - 1 / fps, fps), 0);
  assert.equal(sceneSoundVolumeAt({ ...base, captions: [{ at: start, duration: 1, text: '元動画の声' }] }, sound, start, fps), 0, '打点の保護より声が優先');
  for (const activity of ['photo', 'meal', 'coffee', 'star', 'temple']) for (const source of sceneSoundLibrary[activity].takes) {
    const short = { ...sound, at: 10.011, duration: source.seconds, sourceSeconds: source.seconds, sourcePeak: source.sourcePeak };
    assert.equal(sceneSoundVolumeAt(base, short, 10, fps), Math.min(SCENE_SOUND_GAIN, .098 / source.sourcePeak), `${activity}:最初の打音`);
  }
});

test('同じ場面の二度目は別takeになり、別の場面でも同じ切出しを連続で鳴らさない', () => {
  const first = cue('bus', 0), car = cue('car', 4), second = cue('bus', 8);
  const shared = { ...library, car: { ...library.car, takes: [
    { ...library.car.takes[0], sourceId: library.bus.takes[0].sourceId }, library.car.takes[1],
  ] } };
  const chosen = plan(edit([second, car, first]), undefined, shared);
  assert.deepEqual(chosen.map(sound => sound.file), ['sounds/scenes/bus.wav', 'sounds/scenes/car-alt.wav', 'sounds/scenes/bus-alt.wav']);
  assert.deepEqual(plan(edit([second, car, first]), second, shared), [chosen[2]], '子だけ描いても全体と同じtake');
  const sameOnly = { ...library, car: { ...library.car, takes: [{ ...library.car.takes[0], sourceId: library.bus.takes[0].sourceId }] } };
  assert.deepEqual(plan(edit([first, car]), undefined, sameOnly).map(sound => sound.activity), ['bus'], '代替がなければ同音を重ねない');
});

test('採用した絵・音・根拠がない場面、壊れた時刻・音量データからは鳴らさない', () => {
  const chosen = cue('bus', 2, 3), second = cue('photo', 5, 4), value = edit([chosen, second, { at: 9, duration: 3, action: 'listen' }]);
  assert.deepEqual(plan(value).map(sound => sound.activity), ['bus', 'photo']);
  assert.equal(plan(value, { ...second }).length, 0, '別のcueオブジェクトから鳴らさない');
  for (const absent of [['remori/scenes/bus.png'], library.bus.takes.map(take => take.file)]) {
    assert.deepEqual(plan(value, undefined, library, files.filter(file => !absent.includes(file.name))).map(sound => sound.activity), ['photo']);
  }
  for (const changed of [{ evidenceId: '' }, { mediaId: '' }, { at: NaN }, { at: -1 }, { duration: .1 }, { duration: Infinity }, { at: 19, duration: 3 }]) {
    assert.equal(plan(edit([{ ...chosen, ...changed }])).length, 0);
  }
  for (const changed of [{ seconds: 0 }, { hitAt: -1 }, { hitAt: 99 }, { sourcePeak: NaN }, { sourcePeak: 0 }, { sourceId: '' }]) {
    const invalid = { ...library, bus: { ...library.bus, takes: library.bus.takes.map(take => ({ ...take, ...changed })) } };
    assert.equal(plan(edit([chosen]), undefined, invalid).length, 0);
  }
  const overlaps = plan(edit([cue('bus', 0, 4), cue('car', 1, 4), cue('photo', 3, 4)]));
  for (let i = 1; i < overlaps.length; i++) assert.ok(overlaps[i].at >= overlaps[i - 1].at + overlaps[i - 1].duration, '保存済み構成の重複でもSEを加算しない');
});

test('音源ごとのピークを使い、元動画の声より18dB以上小さくする', () => {
  const base = edit([cue('bus')]);
  for (const sourcePeak of [.12, .35, .8]) {
    const sound = { at: 0, duration: 4, trimBefore: 0, sourcePeak };
    const normal = sceneSoundVolumeAt(base, sound, 1);
    assert.ok(normal <= SCENE_SOUND_GAIN && sourcePeak * normal <= .098 + 1e-8);
    for (const db of [-20, -43, -62]) for (const kind of ['voice-or-unknown', 'environment']) for (const volume of [1, .4, .08]) {
      const value = { ...base, audio: [{ at: .8, from: 2, to: 4, volume }], music: { ducks: [{ at: .8, duration: 2, kind, originalRmsDb: db }] } };
      const level = sceneSoundVolumeAt(value, sound, 1.5);
      assert.ok(20 * Math.log10(sourcePeak * level) <= db + 20 * Math.log10(volume) - 18 + 1e-8);
      assert.ok(sceneSoundVolumeAt(value, sound, .75) < normal, '声の直前から下げる');
      assert.ok(sceneSoundVolumeAt(value, sound, 2.9) < normal, '原音の直後に飛び出さない');
    }
    for (const volume of [0, -1, NaN, undefined]) {
      const value = { ...base, audio: [{ at: .8, from: 2, to: 4, volume }], music: { ducks: [{ at: .8, duration: 2, originalRmsDb: -20 }] } };
      assert.equal(sceneSoundVolumeAt(value, sound, 1.5), 0);
    }
    assert.equal(sceneSoundVolumeAt({ ...base, audio: [{ at: .8, from: 2, to: 4, volume: 1 }] }, sound, 1.5), 0, '原音の大きさが分からなければ消音');
    assert.equal(sceneSoundVolumeAt({ ...base, captions: [{ at: 1, duration: 1, text: '元動画の声' }] }, sound, 1.5), 0, '字幕を伴う声では消音');
    assert.equal(sceneSoundVolumeAt(base, sound, -.1), 0);
    assert.equal(sceneSoundVolumeAt(base, sound, 4), 0);
  }
  assert.equal(plan({ ...base, preferences: { music: 'none' } }).length, 1, '音楽なしでも絵のSEは残す');
});
