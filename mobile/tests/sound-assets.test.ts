import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { soundDurations, type SoundName } from '../src/lib/feedback-engine';

const base = new URL('../assets/sounds/', import.meta.url);
type Source = { sourceId: string; officialUrl: string; license: string; licenseUrl: string; sourceSha256: string; method: string };
const manifest = JSON.parse(readFileSync(new URL('manifest.json', base), 'utf8')) as {
  name: SoundName; take: number; file: string; bytes: number; sha256: string;
  durationMs: number; peakDbFS: number; rmsDbFS: number; sources: Source[];
}[];

test('音源が短いPCMで一覧と一致し、音量と両端の無音を保つ', () => {
  assert.equal(manifest.length, Object.keys(soundDurations).length * 2);
  assert.deepEqual([...new Set(manifest.map(row => row.name))].sort(), Object.keys(soundDurations).sort());
  assert.equal(new Set(manifest.map(row => row.sha256)).size, manifest.length, '別名で同じ波形を使い回さない');
  for (const name of Object.keys(soundDurations)) {
    const takes = manifest.filter(row => row.name === name);
    assert.deepEqual(takes.map(row => row.take).sort(), [0, 1]);
    assert.deepEqual(takes.map(row => row.file).sort(), [`${name}-alt.wav`, `${name}.wav`]);
    assert.notEqual(takes[0].sources[0].sourceSha256, takes[1].sources[0].sourceSha256, `${name}は違うテイクから作る`);
  }
  let total = 0;
  for (const row of manifest) {
    const bytes = readFileSync(new URL(row.file, base)); total += bytes.length;
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF'); assert.equal(bytes.toString('ascii', 8, 12), 'WAVE');
    assert.equal(bytes.readUInt16LE(20), 1); assert.equal(bytes.readUInt16LE(22), 1); assert.equal(bytes.readUInt16LE(34), 16);
    assert.equal(bytes.length, row.bytes); assert.equal(createHash('sha256').update(bytes).digest('hex'), row.sha256);
    const frames = bytes.readUInt32LE(40) / 2;
    assert.equal(frames / bytes.readUInt32LE(24) * 1000, soundDurations[row.name]);
    assert.equal(row.durationMs, soundDurations[row.name]);
    assert.equal(bytes.readInt16LE(44), 0); assert.equal(bytes.readInt16LE(bytes.length - 2), 0);
    let peak = 0, square = 0; for (let at = 44; at < bytes.length; at += 2) { const sample = bytes.readInt16LE(at); peak = Math.max(peak, Math.abs(sample)); square += (sample / 32767) ** 2; }
    const peakDb = 20 * Math.log10(peak / 32767), rmsDb = 20 * Math.log10(Math.sqrt(square / frames));
    assert(peakDb <= -14, `${row.file}: 瞬間音も声より控える`);
    assert(rmsDb >= -44 && rmsDb <= -28, `${row.file}: 無音でも過大な音でもない`);
    assert(Math.abs(peakDb - row.peakDbFS) < .03 && Math.abs(rmsDb - row.rmsDbFS) < .03, row.file);
  }
  assert(total < 1.25 * 1024 * 1024, '24音の余韻を残しても合計1.25MiB未満');
});

test('すべての操作音は公式原本・CC0・固定版ハッシュまでたどれる', () => {
  const originals = JSON.parse(readFileSync(new URL('source-recordings.json', base), 'utf8')) as {
    id: string; path: string; officialUrl: string; license: string; licenseUrl: string; sourceSha256: string; method: string;
  }[];
  const seen = new Set<string>();
  for (const row of manifest) {
    assert(row.sources.length > 0, row.file);
    for (const source of row.sources) {
      const original = originals.find(candidate => candidate.id === source.sourceId);
      assert(original, row.file); seen.add(original.id);
      assert.equal(source.license, 'CC0-1.0'); assert.equal(source.license, original.license);
      assert.equal(source.officialUrl, original.officialUrl); assert.equal(source.licenseUrl, original.licenseUrl);
      assert.equal(source.sourceSha256, original.sourceSha256); assert.match(source.sourceSha256, /^[a-f\d]{64}$/);
      assert.match(source.officialUrl, /^https:\/\/raw\.githubusercontent\.com\/(coreyepstein\/soft-sounds|sgossner\/VCSL)\/[a-f\d]{40}\//);
      assert.match(source.licenseUrl, /^https:\/\/github\.com\/(coreyepstein\/soft-sounds|sgossner\/VCSL)\/blob\/[a-f\d]{40}\/LICENSE$/);
      assert.equal(source.method, original.method);
      assert(!/riser-hook|rizz/i.test(original.path));
    }
  }
  assert.equal(seen.size, originals.length, '使わない原本を一覧に混ぜない');
});
