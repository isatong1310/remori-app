import { mkdir, writeFile, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

// REMORI用の原音合成。固定の種・減衰する共鳴・摩擦音だけを使い、外部素材は使わない。
// 純音のメロディや音程の上昇を避け、木／紙／糸／小さな鈴を同じ小さな空間で鳴らす。
const rate = 44100;
const specs = [
  { name: 'page', ms: 220, peak: -25, label: '本の目次をめくる', material: '紙が一枚すべる音' },
  { name: 'touch', ms: 180, peak: -25, label: 'REMORIにさわる', material: '丸い木のやわらかい共鳴' },
  { name: 'scan', ms: 320, peak: -23, label: '読み取り成功', material: '木の接点に、小さな鈴を一つ' },
  { name: 'insight', ms: 280, peak: -27, label: '新しい気づきが届く', material: '鈴の余韻だけを小さく' },
  { name: 'bind', ms: 680, peak: -20, label: '旅が本のページに結ばれた瞬間', material: '糸が寄る摩擦、木の接点、一つの鈴の余韻' },
];
const out = new URL('../assets/sounds/', import.meta.url);
const review = new URL('../review/1026_02/', import.meta.url);
await mkdir(out, { recursive: true }); await mkdir(new URL('audio/', review), { recursive: true });
function wav(samples) {
  const file = Buffer.alloc(44 + samples.length * 2);
  file.write('RIFF'); file.writeUInt32LE(file.length - 8, 4); file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22);
  file.writeUInt32LE(rate, 24); file.writeUInt32LE(rate * 2, 28); file.writeUInt16LE(2, 32); file.writeUInt16LE(16, 34);
  file.write('data', 36); file.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((value, i) => file.writeInt16LE(Math.round(Math.max(-1, Math.min(1, value)) * 32767), 44 + i * 2));
  return file;
}
function modes(time, frequency, partials, decay) {
  if (time < 0) return 0;
  const attack = 1 - Math.exp(-time / .0018);
  return attack * partials.reduce((sum, [ratio, gain], i) => sum + gain * Math.sin(2 * Math.PI * frequency * ratio * time) * Math.exp(-time / (decay / (1 + i * .6))), 0);
}
const wood = (time, frequency = 420) => modes(time, frequency, [[1, 1], [2.73, .42], [5.12, .11]], .038);
const bell = (time, frequency = 1380) => modes(time, frequency, [[1, .7], [2.01, .31], [2.76, .14], [4.08, .045]], .105);
const manifest = [], sequence = [];
for (const spec of specs) {
  let seed = 102602, low = 0, slow = 0;
  const count = Math.round(rate * spec.ms / 1000), dry = new Float64Array(count), samples = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 0x100000000 * 2 - 1, time = i / rate, p = i / (count - 1);
    low += .18 * (noise - low); slow += .025 * (noise - slow);
    const friction = (low - slow) * (.7 + .2 * Math.sin(time * 137) + .1 * Math.sin(time * 251));
    const paper = friction * Math.sin(Math.PI * p) ** 1.7;
    if (spec.name === 'page') dry[i] = .8 * paper + .08 * wood(time - .018, 510);
    if (spec.name === 'touch') dry[i] = wood(time, 370) + .15 * low * Math.exp(-time / .018);
    if (spec.name === 'scan') dry[i] = .25 * wood(time, 420) + .45 * bell(time - .026);
    if (spec.name === 'insight') dry[i] = .22 * bell(time, 1380) + .035 * wood(time, 420);
    if (spec.name === 'bind') dry[i] = (time < .19 ? friction * Math.sin(Math.PI * time / .19) * 1.4 : 0) + .24 * wood(time - .13, 370) + .48 * bell(time - .185, 1380);
  }
  // 数本の弱い反射で奥行きを加え、長いリバーブや余分な鳴り残りを作らない。
  for (let i = 0; i < count; i++) {
    let value = dry[i];
    for (const [delay, gain] of [[.009, .08], [.017, -.045], [.031, .035], [.047, .02]]) {
      const at = i - Math.round(delay * rate); if (at >= 0) value += dry[at] * gain;
    }
    const fade = Math.min(1, i / (rate * .003), (count - 1 - i) / (rate * .045));
    samples[i] = value * Math.sin(fade * Math.PI / 2) ** 2;
  }
  const peak = samples.reduce((maximum, value) => Math.max(maximum, Math.abs(value)), 0);
  const target = 10 ** (spec.peak / 20);
  for (let i = 0; i < count; i++) samples[i] = samples[i] / peak * target;
  const file = wav(samples), rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / count);
  await writeFile(new URL(`${spec.name}.wav`, out), file);
  await copyFile(new URL(`${spec.name}.wav`, out), new URL(`audio/${spec.name}.wav`, review));
  manifest.push({ name: spec.name, file: `${spec.name}.wav`, label: spec.label, material: spec.material, durationMs: spec.ms, bytes: file.length, peakDbFS: spec.peak, rmsDbFS: +(20 * Math.log10(rms)).toFixed(2), sampleRate: rate, channels: 1, sha256: createHash('sha256').update(file).digest('hex') });
  sequence.push(...samples, ...new Float64Array(rate * .7));
}
await writeFile(new URL('manifest.json', out), JSON.stringify(manifest, null, 2) + '\n');
await writeFile(new URL('audio/sequence.wav', review), wav(sequence));
await writeFile(new URL('listen.html', review), `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>REMORI 効果音の試聴</title><style>body{max-width:760px;margin:36px auto;padding:0 20px;background:#fffaf3;color:#332d2b;font-family:system-ui;line-height:1.8}article{border-bottom:1px solid #dfd3c0;padding:16px 0}audio{width:100%}h1{font-size:24px}small{color:#6c615b}</style><h1>REMORI 効果音の試聴</h1><p>音量を小さくして、一つずつ聞いてください。自動再生はしません。通常のボタン・選択・失敗・録音中・動画再生中は効果音なしです。</p>${manifest.map(row => `<article><h2>${row.label}</h2><p>${row.material}</p><audio controls preload="none" src="audio/${row.file}"></audio><small>${row.file} · ${row.durationMs}ms · ${row.bytes.toLocaleString()} bytes · peak ${row.peakDbFS}dBFS</small></article>`).join('')}<article><h2>5つを順番に</h2><p>紙 → 木 → 読み取り → 気づき → 結ぶ（間に0.7秒の無音）。</p><audio controls preload="none" src="audio/sequence.wav"></audio></article><script>document.querySelectorAll('audio').forEach(a=>a.addEventListener('play',()=>document.querySelectorAll('audio').forEach(b=>{if(a!==b)b.pause()})))</script></html>`);
console.table(manifest.map(({ name, durationMs, bytes, peakDbFS, rmsDbFS }) => ({ name, durationMs, bytes, peakDbFS, rmsDbFS })));
