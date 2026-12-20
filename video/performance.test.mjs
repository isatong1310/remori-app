import test from 'node:test';
import assert from 'node:assert/strict';
import { captionLines, sceneHeadingLayout } from './text-layout.mjs';
import { remoriPerformance } from './remori-performance.mjs';
import { visualShots, mediaRuns } from './visual-runs.mjs';

test('長い場面名もスマホで読める大きさを保ち、選んだ場面・日付の分だけ写真を下げる', () => {
  const text = '夜の水辺に映る金色の建物と明かり';
  const plain = sceneHeadingLayout({ readingLabel: text });
  const selected = sceneHeadingLayout({ readingLabel: text, dateLabel: '2026.11.05', peak: true, selectionIds: ['chosen'] });
  assert.equal(selected.label.lines.join(''), text);
  assert.ok(selected.label.fontSize / 3 >= 20, '360px幅でも場面名は20px以上');
  assert.ok(selected.label.lines.length > 1, '長い場面名を縮めず折り返す');
  assert.ok(selected.height >= 54 + 54 + selected.label.lines.length * selected.label.fontSize * 1.25 + 12 + 46 + 32);
  assert.ok(selected.height > plain.height);
});

test('報告された語尾を孤立させず、確認済み原文を一字も落とさず行にする', () => {
  for (const text of ['「海外に住みたいっていうのが意外とあるのかな」', '「良かった」', '「赤い丸を見つけて、うれしかった。」', '「昔からずっとやりたかったことができて本当に良かった。」', '「これからもずっといっしょにいられるといいなと思いました。」']) {
    const layout = captionLines(text);
    assert.equal(layout.lines.join(''), text);
    assert.ok(layout.lines.length <= 3);
    assert.ok(layout.lines.every(line => [...line].length * layout.fontSize <= layout.width));
    assert.ok(!layout.lines.some(line => /(?:ってい|あるのか|良かっ)$/.test(line)));
  }
});

test('分割不能な長文と本人の改行も実表示の行数に数え、原文を落とさない', () => {
  for (const text of ['あ'.repeat(120), 'https://example.test/' + 'a'.repeat(100), '一行目\n二行目\n' + '🌸'.repeat(80)]) {
    const layout = captionLines(text);
    assert.equal(layout.lines.join(''), text);
    assert.ok(layout.lines.length > 3);
    assert.ok(layout.lines.every(line => [...line].length * layout.fontSize <= layout.width));
    assert.ok(layout.lines.every(line => !line.includes('\n') || line.endsWith('\n')));
  }
});

test('REMORIは素材の脇で接地し、言葉を読む間に画面を横断しない', () => {
  for (const action of ['guide', 'peek', 'hop', 'listen', 'tie']) {
    const samples = Array.from({ length: 120 }, (_, frame) => remoriPerformance({ action, frame, duration: 4 }));
    assert.ok(new Set(samples.map(p => p.pose)).size >= 2, action);
    const middle = samples.slice(30, 100);
    assert.ok(Math.max(...middle.map(p => p.x)) - Math.min(...middle.map(p => p.x)) < 2, action);
    assert.deepEqual(samples[60], remoriPerformance({ action, frame: 60, duration: 4 }));
    assert.ok(samples.every(p => p.width < 1080 / 4 && p.x >= 0 && p.x + p.width <= 1080), '素材を隠さない大きさで画面内に残る');
    assert.equal(Math.max(...middle.map(p => p.y)) - Math.min(...middle.map(p => p.y)), 0, `${action}:浮遊を繰り返さない`);
  }
});

test('同じ写真の文字ページは一続きに描き、動画の区間や違う静止フレームは結合しない', () => {
  const shots = [
    { mediaId: 'p', kind: 'photo', at: 0, duration: 4, peak: true },
    { mediaId: 'p', kind: 'photo', at: 4, duration: 3, reflection: 'owner' },
    { mediaId: 'v', kind: 'video', at: 7, duration: 3 },
    { mediaId: 'v', kind: 'freeze', at: 10, duration: 3, freezeAt: 2 },
    { mediaId: 'v', kind: 'freeze', at: 13, duration: 3, freezeAt: 3 },
  ];
  const before = structuredClone(shots), visible = visualShots(shots);
  assert.equal(visible.length, 4); assert.equal(visible[0].duration, 7); assert.equal(visible[0].peak, true);
  assert.deepEqual(shots, before, '保存済みJSONを変更しない');
  assert.deepEqual(mediaRuns(shots).map(s => s.duration), [7, 9], '短い内部shot数を見かけの切替数と数えない');
  const saved = [{ ...shots[0], caption: '先に話した言葉' }, { ...shots[1], caption: '後で話した言葉' }];
  assert.deepEqual(visualShots(saved).map(s => s.caption), ['先に話した言葉', '後で話した言葉'], '保存済みの別字幕を最初の文で上書きしない');
});

test('言葉を読む場面ではREMORIの全身が字幕の上に収まり、きびきびでも素材の速度は変えない', () => {
  for (const pace of ['natural', 'brisk', 'gentle']) for (const action of ['guide', 'listen', 'tie']) {
    for (let frame = 0; frame < 120; frame++) {
      const p = remoriPerformance({ action, frame, duration: 4, words: true, pace });
      // 拡縮と回転の余白を含め、3行の字幕領域（下端84 + 本文最大294 + 見出し45）に入らない。
      assert.ok(p.y + p.height * 1.13 < 1497, `${action}:${frame}`);
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.angle));
    }
  }
});
