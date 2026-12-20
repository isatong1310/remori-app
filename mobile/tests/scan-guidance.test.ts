import test from 'node:test';
import assert from 'node:assert/strict';
import { scanGuidance } from '../src/lib/scan-guidance';

test('初回スキャンはAndroidの背面を案内する', () => {
  assert.equal(scanGuidance('android'), 'Androidの背面のまんなかを、そっと近づけてね。');
});

test('iPhoneと既存のWeb見本の案内は変えない', () => {
  for (const platform of ['ios', 'web']) {
    assert.equal(scanGuidance(platform), 'iPhoneの上のほうを、そっと近づけてね。');
  }
});
