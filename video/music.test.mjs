import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { buildEditPlan, validEditPlan, inspectEditPlan } from './edit-plan.mjs';
import { musicVolumeAt, musicTrack, normalizeMusic } from './music.mjs';

function fixture(clip = {}, items = []) {
  return buildEditPlan({ book: { items, reading: { clips: { video: { sure: true, hasAudio: true, durationSec: 8,
    best: { from: 1, to: 5 }, speech: [], volume: [{ at: 1, db: -43 }], ...clip } } } },
  media: [{ id: 'first', kind: 'photo' }, { id: 'video', kind: 'video', duration_sec: 8 }, { id: 'peak', kind: 'photo' }], peakMediaId: 'peak' });
}

test('確かに声のない環境音は曲の床を残し、原音は同期区間の一度を等倍で再生する', () => {
  const plan = fixture(), duck = plan.music.ducks[0], cue = plan.audio[0];
  assert.ok(validEditPlan(plan));
  assert.equal(duck.kind, 'environment'); assert.equal(duck.volume, .20);
  assert.equal(musicVolumeAt(plan, cue.at + .5), .20);
  assert.equal(cue.volume, 1); assert.equal(plan.audio.length, 1);
  assert.deepEqual(inspectEditPlan(plan).syncErrors, []);
  assert.deepEqual(inspectEditPlan(plan).repeatedSourceIntervals, []);
});

test('読み取り不明・speech未取得・小声・確かなsound原文は環境音と決めずに保護する', () => {
  const sound = { id: 'heard', kind: 'sound', mediaId: 'video', text: '静かなひと言', sure: true, source: 'reading', from: 1, to: 2 };
  for (const [clip, items] of [[{ sure: false }, []], [{ speech: undefined }, []], [{ speech: [{ text: 'はい', from: 1, to: 2 }] }, []], [{}, [sound]]]) {
    const plan = fixture(clip, items), duck = plan.music.ducks[0];
    assert.equal(duck.kind, 'voice-or-unknown');
    assert.ok(20 * Math.log10(.65 * duck.volume) <= -55 + 1e-9);
    assert.ok(musicVolumeAt(plan, duck.at + .5) <= duck.volume + 1e-9);
  }
  const unread = fixture({ sure: false, speech: undefined, volume: undefined });
  assert.equal(unread.music.ducks[0].volume, .015);
  const quiet = fixture({ speech: [{ text: 'はい' }], volume: [{ at: 1, db: -62 }] });
  assert.ok(20 * Math.log10(.65 * quiet.music.ducks[0].volume) <= -74 + 1e-9);
});

test('新ミックスは0.6秒前から下げ0.9秒で戻し、山場を控えめに上げて末尾を0にする', () => {
  const plan = fixture(), duck = plan.music.ducks[0], end = duck.at + duck.duration;
  assert.equal(plan.music.attack, .6); assert.equal(plan.music.release, .9);
  assert.ok(musicVolumeAt(plan, duck.at - .5) > musicVolumeAt(plan, duck.at - .1));
  assert.ok(musicVolumeAt(plan, end + .1) < musicVolumeAt(plan, end + .8));
  const peak = plan.shots.find(s => s.peak);
  assert.equal(plan.music.swell.at, peak.at); assert.equal(plan.music.swell.duration, peak.duration);
  assert.ok(Math.abs(musicVolumeAt(plan, peak.at + 1.2) - .65) < 1e-9);
  for (let frame = 0; frame <= plan.duration * 30; frame++) {
    const gain = musicVolumeAt(plan, frame / 30);
    assert.ok(gain >= 0 && gain <= .65 + 1e-9);
  }
  assert.equal(musicVolumeAt(plan, 0), 0); assert.equal(musicVolumeAt(plan, plan.duration), 0);
  assert.equal(musicVolumeAt(plan, plan.duration + 1), 0); assert.equal(musicVolumeAt(plan, -1), 0);
  assert.equal(validEditPlan({ ...plan, music: { ...plan.music, ducks: [{ ...duck, kind: 'voice-or-unknown', volume: .20 }] } }), false);
});

test('保存済みv2の旧曲・0.2/0.35秒の包絡とv1をそのまま再現する', () => {
  const saved = fixture();
  saved.music = { file: 'sounds/memory-walk.wav', bpm: 120, volume: .55, underOriginal: .045,
    ducks: [{ at: 4, duration: 2, volume: .015, originalRmsDb: null }] };
  assert.ok(validEditPlan(JSON.parse(JSON.stringify(saved))));
  assert.ok(Math.abs(musicVolumeAt(saved, 3.9) - (.55 + .015) / 2) < 1e-9);
  assert.ok(Math.abs(musicVolumeAt(saved, 6.175) - (.55 + .015) / 2) < 1e-9);
  assert.equal(musicVolumeAt(saved, 3.7), .55);
  assert.ok(Math.abs(musicVolumeAt(saved, 4.5) - .015) < 1e-9);
  assert.equal(musicVolumeAt(saved, saved.duration), 0);
  assert.ok(validEditPlan({ ...saved, music: { ...saved.music, volume: .12 } }));
  assert.ok(validEditPlan({ ...saved, version: 1, duration: 30, music: undefined }));
  assert.equal(musicVolumeAt({ ...saved, music: undefined }, 5), 0);
});

test('新曲PCMの実測値は報告と一致し、曲中に無音の穴やクリップがない', () => {
  const wav = readFileSync(new URL('./public/sounds/memory-thread.wav', import.meta.url));
  const report = JSON.parse(readFileSync(new URL('./public/sounds/memory-thread.json', import.meta.url), 'utf8'));
  assert.equal(createHash('sha256').update(wav).digest('hex'), report.sha256);
  assert.equal(wav.readUInt32LE(24), 22050); assert.equal((wav.length - 44) / 2 / 22050, 90);
  let peak = 0, square = 0, quiet = 0;
  for (let at = 44; at < wav.length; at += 4410) {
    let sum = 0;
    for (let i = at; i < Math.min(at + 4410, wav.length); i += 2) { const sample = wav.readInt16LE(i) / 32768; peak = Math.max(peak, Math.abs(sample)); sum += sample * sample; }
    square += sum;
    const second = (at - 44) / 2 / 22050;
    if (second >= 1 && second < 89 && 20 * Math.log10(Math.sqrt(sum / 2205)) < -40) quiet++;
  }
  assert.equal(quiet, 0); assert.ok(peak <= .65);
  assert.ok(Math.abs(20 * Math.log10(Math.sqrt(square / ((wav.length - 44) / 2))) - report.rmsDb) < 1e-9);
  assert.ok(report.rmsDb > -22 && report.rmsDb < -10);
  assert.ok(report.minimum100msRmsDbExcludingEdgeSecond > -30);
});

test('3つの雰囲気は別の自作曲へ届き、音楽なしでも動画の原音を残す', () => {
  const source = fixture();
  const media = [{ id: 'first', kind: 'photo' }, { id: 'video', kind: 'video', duration_sec: 8 }];
  const book = { items: [], reading: { clips: { video: { sure: true, hasAudio: true, durationSec: 8, best: { from: 1, to: 5 }, speech: [], volume: [] } } } };
  for (const music of ['warm', 'bright', 'calm', 'none']) {
    const plan = buildEditPlan({ book, media, preferences: { music } });
    assert.ok(validEditPlan(plan), music);
    assert.equal(plan.music?.file ?? null, musicTrack(music));
    assert.ok(plan.audio.length > 0);
    if (music === 'none') {
      assert.equal(musicVolumeAt(plan, 2), 0);
      assert.equal(validEditPlan({ ...plan, music: source.music }), false, '音楽なしの希望と音源が食い違う注文は拒否する');
    }
  }
  assert.equal(normalizeMusic('remote-url'), 'warm');
  assert.equal(musicTrack('https://untrusted.invalid/song.mp3'), 'sounds/memory-thread.wav');
});

test('軽やか・静かは別のPCMで、90秒の原音優先ミックスに使える', () => {
  const hashes = new Set();
  for (const mood of ['warm', 'bright', 'calm']) {
    const wav = readFileSync(new URL(`./public/${musicTrack(mood)}`, import.meta.url));
    hashes.add(createHash('sha256').update(wav).digest('hex'));
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wav.readUInt32LE(24), 22050);
    assert.equal((wav.length - 44) / 2 / 22050, 90);
    let peak = 0, square = 0;
    for (let at = 44; at < wav.length; at += 2) {
      const value = wav.readInt16LE(at) / 32768;
      peak = Math.max(peak, Math.abs(value)); square += value * value;
    }
    assert.ok(peak <= .65, `${mood}: 原音のduck計算のピーク上限を守る`);
    assert.ok(20 * Math.log10(Math.sqrt(square / ((wav.length - 44) / 2))) > -28, `${mood}: 音が消えたような曲にしない`);
  }
  assert.equal(hashes.size, 3, 'ラベルだけ変えた同じ音源にしない');
});
