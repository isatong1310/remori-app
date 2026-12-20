import test from 'node:test';
import assert from 'node:assert/strict';
import { talkColor as c, tripTalkColor as tc } from '../src/lib/talk-colors';

function luminance(hex: string) {
  const rgb = hex.slice(1).match(/../g)!.map(value => parseInt(value, 16) / 255)
    .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
}
function contrast(foreground: string, background: string) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + .05) / (values[1] + .05);
}

test('暗い旅の本文・本人の言葉・入力文字は背景と7:1以上', () => {
  for (const background of [c.background, c.surface, tc.me]) {
    assert.ok(contrast(c.ink, background) >= 7, `${c.ink} / ${background}`);
  }
});

test('名前・段階・案内・削除・無効な操作の文字も4.5:1以上', () => {
  for (const background of [c.background, c.surface, tc.me, c.disabled]) {
    for (const foreground of [c.muted, tc.accent]) {
      assert.ok(contrast(foreground, background) >= 4.5, `${foreground} / ${background}`);
    }
  }
  // 押している間も文字を読める。実際の描画・透過はcapture.mjsでも検査する。
  for (const background of [c.action, '#a9151f']) assert.ok(contrast(c.ink, background) >= 4.5);
});
