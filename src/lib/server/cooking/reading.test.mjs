import test from 'node:test';
import assert from 'node:assert/strict';
import { loader } from '../../../../scripts/sim-kizuki/runtime.mjs';
import * as contract from '../../../../video/reading-contract.mjs';
const load = loader({ '../../../../video/reading-contract.mjs': contract });
const { readMedia } = await load('src/lib/server/cooking/reading.ts');
const media = [{ id: 'p1', kind: 'photo', url: 'https://example.invalid/photo.png' }];

test('読み取りの差し替え・失敗・時間上限・費用上限をサーバーでも守る', async () => {
  const success = await readMedia(media, { reader: async () => ({ photos: { p1: { what: '架空の風車', sure: true, people: 0, energy: 2 } }, metrics: { estimatedUsd: .001 } }) });
  assert.equal(success.status, 'ready'); assert.equal(success.photos.p1.sure, true);
  const failure = await readMedia(media, { reader: async () => { throw Error('offline'); } }); assert.equal(failure.status, 'unavailable');
  let signal;
  const timed = await readMedia(media, { limits: { maxMs: 5 }, reader: async (_request, s) => { signal = s; return new Promise(() => {}); } });
  assert.equal(timed.status, 'unavailable'); assert.equal(signal.aborted, true);
  const costly = await readMedia(media, { reader: async () => ({ ...success, metrics: { estimatedUsd: 1 } }) }); assert.equal(costly.status, 'unavailable');
  assert.equal(Object.keys(failure.photos).length, 0);
});
