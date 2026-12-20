import test from 'node:test';
import assert from 'node:assert/strict';
import { activities } from './activity.mjs';
import { sceneAsset, scenePerformance } from './scene-assets.mjs';

test('届いた名前の透過PNGだけを使い、未着・空ファイル・別形式は本体へ戻す', () => {
  const files = [{ name: 'remori/scenes/bus.png', sizeInBytes: 123 }, { name: 'remori/scenes/train.png', sizeInBytes: 0 },
    { name: 'remori/scenes/airplane.jpg', sizeInBytes: 123 }, { name: 'another/telescope.png', sizeInBytes: 123 }];
  assert.equal(sceneAsset('bus', files), 'remori/scenes/bus.png');
  for (const activity of ['train', 'airplane', 'telescope', 'sleep']) assert.equal(sceneAsset(activity, files), null);
  assert.equal(sceneAsset('bus', undefined), null);
  assert.equal(sceneAsset('bus', []), null);
  assert.equal(sceneAsset('../../brand/logo', files), null);
});

test('36種類を同じ名前で受け取り、一部の納品でも他の演出を妨げない', () => {
  for (const activity of activities) {
    const name = `remori/scenes/${activity}.png`;
    assert.equal(sceneAsset(activity, [{ name, sizeInBytes: 123 }]), name);
    const other = activities.find(value => value !== activity);
    assert.equal(sceneAsset(other, [{ name, sizeInBytes: 123 }]), null);
  }
});

test('未着の絵は既存本体の表情で反応し、上下の浮遊を繰り返さない', () => {
  for (const activity of activities) {
    const frames = Array.from({ length: 121 }, (_, frame) => scenePerformance(activity, frame / 120, false));
    assert.ok(new Set(frames.map(value => value.pose)).size > 1, activity);
    assert.ok(frames.every(value => value.y === 0 && value.scale === 1), activity);
    assert.ok(frames.at(-1).angle === 0, `${activity}: 最後は落ち着いて受け止める`);
    for (const illustrated of [false, true]) for (const progress of [-1, 0, .5, 1, 2, NaN]) {
      const value = scenePerformance(activity, progress, illustrated);
      assert.ok([value.x, value.y, value.angle, value.scale].every(Number.isFinite));
      assert.deepEqual(value, scenePerformance(activity, progress, illustrated));
    }
  }
});

test('納品された絵の向きに走り、飛行機は右上へ飛ぶ。全36場面を共通の浮遊へ戻さない', () => {
  for (const activity of ['bus', 'train', 'walk', 'bicycle', 'car', 'surf', 'ski', 'skate']) {
    assert.ok(scenePerformance(activity, .8, true).x < scenePerformance(activity, .2, true).x - 300, activity);
  }
  for (const activity of ['run', 'airplane']) assert.ok(scenePerformance(activity, .8, true).x > scenePerformance(activity, .2, true).x + 400, activity);
  assert.ok(scenePerformance('airplane', .8, true).y < scenePerformance('airplane', .2, true).y - 200);
  const signatures = activities.map(activity => JSON.stringify([.2, .4, .6, .8].map(progress => scenePerformance(activity, progress, true))));
  assert.equal(new Set(signatures).size, 36, '対象ごとの進み方・注目点を共通enterへまとめない');
  for (const activity of ['sleep', 'camp', 'temple']) {
    const settled = [.82, .9, 1].map(progress => scenePerformance(activity, progress, true));
    assert.ok(settled.every(motion => motion.angle === 0), `${activity}: 静かな場面は最後に落ち着く`);
  }
  const delta = (activity, progress, coordinate) => Math.abs(scenePerformance(activity, progress + .001, true)[coordinate] - scenePerformance(activity, progress - .001, true)[coordinate]);
  assert.ok(delta('train', .28, 'x') > 1, '通過する電車は途中で停止しない');
  assert.ok(delta('airplane', .52, 'y') > 1, '飛行機は上昇の途中で停止しない');
  assert.equal(delta('bus', .55, 'x'), 0, 'バスの停車だけは一度止まる');
});
