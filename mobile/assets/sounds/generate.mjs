import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

// 公式配布のCC0素材だけを編集する。正弦波・ノイズで音を作らない。
// 原本の取得先・固定版・ハッシュは source-recordings.json。実行にはffmpegが必要。
// node mobile/assets/sounds/generate.mjs <soft-sounds/ と vcsl/ を置いたディレクトリ>
const rate = 44100, out = new URL('./', import.meta.url);
const rawRoot = resolve(process.argv[2] ?? fileURLToPath(new URL('../../../video/out/1106-sound-refresh/sources/', import.meta.url)));
const originals = JSON.parse(await readFile(new URL('source-recordings.json', out), 'utf8'));
const sha256 = value => createHash('sha256').update(value).digest('hex');
const db = value => 20 * Math.log10(Math.max(value, 1e-12));
const amplitude = value => 10 ** (value / 20);
const specs = [
  { name: 'page', ms: 640, label: '本の目次をめくる', material: '厚手の紙が一枚めくれるFoley', peak: -18, rms: -33 },
  { name: 'touch', ms: 240, label: 'REMORIにさわる', material: 'オークの机を指でそっとたたくFoley', peak: -18, rms: -35 },
  { name: 'scan', ms: 680, label: '読み取り成功', material: 'ハンドチャイムを一度鳴らした短い余韻', peak: -20, rms: -33 },
  { name: 'insight', ms: 720, label: '新しい気づきが届く', material: '高めのハンドチャイムの小さな余韻', peak: -24, rms: -35 },
  { name: 'bind', ms: 1000, label: '旅が本のページに結ばれた瞬間', material: '絹の布が流れるFoleyと、ハンドチャイムの余韻', peak: -19, rms: -33 },
  { name: 'send', ms: 440, label: '写真・動画や言葉を送る', material: '一枚のカードを前へ配るFoley', peak: -17, rms: -35 },
  { name: 'reply', ms: 240, label: '返事の冒頭が届く', material: '木の机に指先が触れる小さなFoley', peak: -20, rms: -38 },
  { name: 'select', ms: 140, label: '写真や答えを選ぶ', material: '弱くたたいたウッドブロックの短い接点', peak: -22, rms: -38 },
  { name: 'lift', ms: 400, label: '長押しで写真・動画を持ち上げる', material: 'カードを持ち上げる短い摩擦のFoley', peak: -22, rms: -35 },
  { name: 'place', ms: 580, label: '写真・動画を置く', material: 'カードが机に置かれるFoley', peak: -17, rms: -35 },
  { name: 'uploaded', ms: 620, label: '選んだ写真・動画を送り終える', material: 'カードが落ち着く接点と摩擦のFoley', peak: -19, rms: -33 },
  { name: 'videoReady', ms: 1000, label: '待っていた動画ができる', material: '低めのハンドチャイムが静かに収まる余韻', peak: -22, rms: -32 },
];

function wav(samples) {
  const file = Buffer.alloc(44 + samples.length * 2);
  file.write('RIFF'); file.writeUInt32LE(file.length - 8, 4); file.write('WAVEfmt ', 8); file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22); file.writeUInt32LE(rate, 24); file.writeUInt32LE(rate * 2, 28); file.writeUInt16LE(2, 32); file.writeUInt16LE(16, 34);
  file.write('data', 36); file.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((value, index) => file.writeInt16LE(Math.round(value * 32767), 44 + index * 2));
  return file;
}
function meters(samples) {
  let power = 0, peak = 0;
  for (const value of samples) { power += value * value; peak = Math.max(peak, Math.abs(value)); }
  return { peak, rms: Math.sqrt(power / samples.length) };
}
function trimLead(samples) {
  // 原本の録音開始の空白だけ除く。音の立上りは8ms残し、速度・音程は変えない。
  const window = Math.round(rate * .005), energy = [];
  for (let start = 0; start < samples.length; start += window) energy.push(meters(samples.subarray(start, Math.min(start + window, samples.length))).rms);
  const threshold = Math.max(...energy) * .035, first = Math.max(0, energy.findIndex(value => value >= threshold));
  return Math.max(0, first * window - Math.round(rate * .008));
}
async function layer(id, ms, fadeMs = 60) {
  const original = originals.find(source => source.id === id);
  if (!original || original.license !== 'CC0-1.0') throw Error(`出どころを確認できない音: ${id}`);
  const path = resolve(rawRoot, original.path), raw = await readFile(path);
  if (sha256(raw) !== original.sourceSha256) throw Error(`原本が変わっています: ${id}`);
  const decoded = spawnSync('ffmpeg', ['-v', 'error', '-i', path, '-af', 'highpass=f=80,lowpass=f=7000,acompressor=threshold=0.02:ratio=3:attack=2:release=80:knee=2.8', '-ar', String(rate), '-ac', '1', '-f', 'f32le', 'pipe:1'], { maxBuffer: 24 * 1024 * 1024 });
  if (decoded.status !== 0) throw Error(`デコードできません: ${id}: ${decoded.stderr}`);
  const values = new Float32Array(decoded.stdout.buffer.slice(decoded.stdout.byteOffset, decoded.stdout.byteOffset + decoded.stdout.byteLength));
  const start = trimLead(values), samples = new Float64Array(Math.round(rate * ms / 1000));
  const available = Math.min(samples.length, values.length - start), fade = Math.min(Math.round(rate * fadeMs / 1000), available / 2);
  for (let index = 0; index < available; index++) {
    const fadeIn = Math.min(1, index / (rate * .003)), fadeOut = Math.min(1, (available - 1 - index) / fade);
    samples[index] = values[start + index] * fadeIn * fadeOut * fadeOut;
  }
  return { samples, source: { sourceId: original.id, officialUrl: original.officialUrl, license: original.license, licenseUrl: original.licenseUrl, sourceSha256: original.sourceSha256, method: original.method, trimStartMs: +(1000 * start / rate).toFixed(2) } };
}

const manifest = [];
for (const spec of specs) for (const take of [0, 1]) {
  const resonant = ['scan', 'insight', 'videoReady', 'bind'].includes(spec.name);
  const main = await layer(`${spec.name}-${take}`, spec.ms - (spec.name === 'bind' ? 150 : 0), resonant ? Math.min(340, spec.ms * .4) : 55);
  const sources = [main.source], samples = new Float64Array(Math.round(rate * spec.ms / 1000));
  if (spec.name === 'bind') {
    const cloth = await layer(`bind-cloth-${take}`, 620, 100);
    const mainGain = amplitude(-23) / meters(main.samples).peak, clothGain = amplitude(-27) / meters(cloth.samples).peak;
    const at = Math.round(rate * .15);
    main.samples.forEach((value, index) => { samples[index + at] += value * mainGain; });
    cloth.samples.forEach((value, index) => { samples[index] += value * clothGain; });
    sources.push(cloth.source);
  } else samples.set(main.samples);
  const before = meters(samples), gain = Math.min(amplitude(spec.peak) / before.peak, amplitude(spec.rms) / before.rms);
  for (let index = 0; index < samples.length; index++) samples[index] *= gain;
  samples[0] = 0; samples[samples.length - 1] = 0;
  const file = `${spec.name}${take ? '-alt' : ''}.wav`, buffer = wav(samples), after = meters(samples);
  await writeFile(new URL(file, out), buffer);
  manifest.push({ name: spec.name, file, take, label: spec.label, material: spec.material, durationMs: spec.ms, bytes: buffer.length, peakDbFS: +db(after.peak).toFixed(2), rmsDbFS: +db(after.rms).toFixed(2), sampleRate: rate, channels: 1, sha256: sha256(buffer), sources, processing: '44.1kHz mono PCM16 / HPF 80Hz・LPF 7kHz / 突出した接点を3:1で抑制 / 冒頭無音を整理 / 3ms立上り・末尾フェード / 音量調整。速度・音程の変更なし。' });
}
await writeFile(new URL('manifest.json', out), JSON.stringify(manifest, null, 2) + '\n');
console.table(manifest.map(({ file, durationMs, peakDbFS, rmsDbFS }) => ({ file, durationMs, peakDbFS, rmsDbFS })));
