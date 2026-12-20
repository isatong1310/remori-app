import test from 'node:test';
import assert from 'node:assert/strict';
import { loader } from '../../../../scripts/sim-kizuki/runtime.mjs';

const media = [{ id: 'p1', kind: 'photo', storage_path: 'm/p1.png' }, { id: 'v1', kind: 'video', storage_path: 'm/v1.mp4', duration_sec: 5 }];
const unavailable = { version: 1, status: 'unavailable', photos: {}, clips: {}, unread: ['p1', 'v1'], metrics: { elapsedMs: 3, frames: 0, transcribedSeconds: 0, estimatedUsd: 0 } };

for (const failed of [false, true]) test(`準備は読み取り${failed ? '失敗' : '成功'}を同じ素材帳に記録して完了する`, async () => {
  const saved = new Map(), updates = [], progress = [];
  const reading = failed ? unavailable : { ...unavailable, status: 'partial', photos: { p1: { what: '黄色い風車', sure: true, subject: { x: .5, y: .5, w: .4, h: .6 }, detail: null, energy: 3, people: 0, colors: ['#ffff00'] } }, unread: ['v1'] };
  const storage = { from: () => ({ upload: async (path, body) => { saved.set(path, JSON.parse(body)); return {}; } }) };
  const load = loader({
    'server-only': {},
    'src/lib/server/storage.ts': { mediaStorage: storage },
    'src/lib/server/clients.ts': { supabase: { from: () => ({ update: data => ({ eq: async () => { updates.push(data); return {}; } }) }) } },
    'src/lib/server/usage.ts': { logUsage: async () => { throw Error('架空の計測でAI使用量を作らない'); } },
    'src/lib/server/memories.ts': { listMedia: async () => media, signedViewUrls: async () => new Map(media.map(m => [m.storage_path, 'https://example.invalid/' + m.id])) },
    'src/lib/server/cooking/reading.ts': { readMedia: async items => { assert.equal(items.length, 2); return reading; } },
  });
  const prep = await load('src/lib/server/cooking/prep.ts');
  const result = await prep.runPrep({ id: 'm', title: '風車の公園', owner_id: 'o', companions: 'friends', place_name: '架空市', start_date: '2026-11-01', end_date: '2026-11-02' }, p => progress.push(p));
  assert.equal(result.materials_version, 1);
  assert.equal(result.items[1].scene, '');
  assert.equal(result.items[1].sure, false);
  assert.equal(updates[1].ai_note, null);
  assert.ok(saved.has('m/_materials.json'));
  assert.ok(saved.has('m/_prep.json'));
  assert.equal(saved.get('m/_materials.json').reading.status, reading.status);
  assert.equal(progress.at(-1).completed, 1);
  assert.equal(JSON.stringify(result).includes('動画の中身はまだ見られません'), false);
  if (failed) assert.equal(result.summary, '');
});
