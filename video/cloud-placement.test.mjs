import test from 'node:test';
import assert from 'node:assert/strict';
import { CLOUD_ART, cloudLayout, cloudPhase, cloudPosition } from './cloud-placement.mjs';

const fit = (ratio, maxHeight = 1510, top = 220) => {
  const width = Math.min(964, (maxHeight - 20) * ratio), height = width / ratio;
  return { left: (1080 - width - 20) / 2, top: top + (maxHeight - height - 20) / 2, width: width + 20, height: height + 20 };
};
const area = rect => Math.max(0, rect.right - rect.left) * Math.max(0, rect.bottom - rect.top);
const intersect = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
const visibleArea = (position, frame, top, bottom) => {
  const bounds = intersect({ ...position, right: position.left + position.width, bottom: position.top + position.width * CLOUD_ART.height / CLOUD_ART.width }, { left: 8, right: 1072, top, bottom });
  return area(bounds) - area(intersect(bounds, { ...frame, right: frame.left + frame.width, bottom: frame.top + frame.height }));
};

test('実素材の入り方：大きい縦・横・正方形でも本文の雲が余白へ残る', () => {
  for (const ratio of [9 / 16, 3 / 4, 1, 4 / 3, 16 / 9]) for (const maxHeight of [1510, 1160, 770]) for (let index = 0; index < 6; index++) {
    const frame = fit(ratio, maxHeight), tracks = cloudLayout({ frame, top: 220, bottom: 1856, index });
    assert.ok(tracks.length > 0 && tracks.length <= 2, '狭い左右だけを見て候補を捨てない');
    for (const time of [.8, 1.8, 2.8]) assert.ok(tracks.some(track => visibleArea(cloudPosition(track, time, 3.5), frame, 220, 1856) > 1200), `${ratio},${maxHeight},${index},${time}: 写真の後ろに全て隠れない`);
  }
});

test('横写真は写真下の空間、縦いっぱいの写真は側面を使う', () => {
  const wide = fit(16 / 9), portrait = fit(9 / 16);
  const a = cloudLayout({ frame: wide, top: 220, bottom: 1856 });
  assert.deepEqual(a.map(track => track.zone), ['below', 'above']);
  assert.ok(a[0].top < wide.top + wide.height, '写真の縁の後ろから流す');
  assert.ok(a[0].top + a[0].width * CLOUD_ART.height / CLOUD_ART.width > wide.top + wide.height, '下の余白にも見える');
  const b = cloudLayout({ frame: portrait, top: 220, bottom: portrait.top + portrait.height + 30 });
  assert.deepEqual(b.map(track => track.zone), ['left', 'right']);
});

test('言葉・字幕のある画面も雲を消さず、一つに抑えて文字の面を空ける', () => {
  const bottom = 1300, frame = fit(3 / 4, 650, 220);
  for (let index = 0; index < 6; index++) {
    const tracks = cloudLayout({ frame, top: 220, bottom, index, quiet: true });
    assert.equal(tracks.length, 1);
    const track = tracks[0];
    assert.ok(track.opacity <= .55);
    assert.ok(track.top >= 220 && track.top + track.width * CLOUD_ART.height / CLOUD_ART.width <= bottom);
    assert.ok(visibleArea(cloudPosition(track, 1.5, 3), frame, 220, bottom) > 1200);
  }
});

test('横に流れる距離があり、方向・高さ・幅・速さが同じ型で続かない', () => {
  const variants = Array.from({ length: 6 }, (_, index) => cloudLayout({ frame: fit(16 / 9), top: 220, bottom: 1856, index }));
  assert.ok(new Set(variants.map(([track]) => track.speed)).size >= 4);
  assert.ok(new Set(variants.map(([track]) => track.width)).size >= 4);
  assert.ok(new Set(variants.map(([track]) => track.top)).size >= 4);
  for (const tracks of variants) for (const track of tracks) {
    const start = cloudPosition(track, .8, 4), end = cloudPosition(track, 2.8, 4);
    assert.ok(Math.abs(end.left - start.left) >= 100, '12pxの揺れに戻さない');
    assert.equal(start.top, end.top, '縦には浮遊しない');
    assert.equal(cloudPosition(track, 0, 4).opacity, 0);
    assert.equal(cloudPosition(track, 4, 4).opacity, 0);
    assert.deepEqual(cloudPosition(track, 1.8, 4), cloudPosition(track, 1.8, 4), '分割書き出しの順番に依存しない');
  }
});

test('長い登録情報では残った領域だけに描き、寸法未確定や領域なしなら待つ', () => {
  assert.deepEqual(cloudLayout({ frame: null, top: 220, bottom: 1856 }), []);
  assert.deepEqual(cloudLayout({ frame: fit(1), top: 1830, bottom: 1856 }), []);
  const top = 1300, bottom = 1856;
  for (const track of cloudLayout({ frame: fit(1, 400, top), top, bottom })) {
    assert.ok(track.top >= top && track.top + track.width * CLOUD_ART.height / CLOUD_ART.width <= bottom);
  }
});


test('長い一枚・長文の後半でも、雲が流れ去ったままにならない', () => {
  const frame = fit(3 / 4, 770), duration = 28;
  const positions = [];
  for (const seconds of [1.5, 7.5, 13.5, 19.5, 25.5]) {
    const phase = cloudPhase(seconds, duration);
    const [track] = cloudLayout({ frame, top: 220, bottom: 1300, index: phase.pass, quiet: true });
    const position = cloudPosition(track, phase.seconds, phase.duration);
    assert.ok(position.opacity > .5);
    assert.ok(visibleArea(position, frame, 220, 1300) > 1200);
    positions.push([position.left, position.top, position.width]);
  }
  assert.equal(new Set(positions.map(JSON.stringify)).size, positions.length);
  const end = cloudPhase(duration, duration);
  const [track] = cloudLayout({ frame, top: 220, bottom: 1300 });
  assert.equal(cloudPosition(track, end.seconds, end.duration).opacity, 0);
});
