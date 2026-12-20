// 公式CC0素材の切り出し・整音・mix。発振器や乱数ノイズで音を作らない。
// node video/make-scene-sounds.mjs --source-dir <原本キャッシュ>
// 初回取得のみ --download を明示。欠損や条件不明時は合成音へ逃がさず停止する。
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { activities } from './activity.mjs';
import { sceneSoundRecipes } from './scene-sound-recipes.mjs';

export const sampleRate = 48000;
const root = fileURLToPath(new URL('./', import.meta.url));
const registry = JSON.parse(readFileSync(new URL('./scene-sound-sources.json', import.meta.url), 'utf8'));
const sources = new Map(registry.sources.map(source => [source.id, source]));
export const sha256 = data => createHash('sha256').update(data).digest('hex');
const smooth = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

function sourcePath(folder, source) {
  const path = resolve(folder, source.cachePath), rel = relative(resolve(folder), path);
  if (rel.startsWith('..') || isAbsolute(rel)) throw Error(`原本パスがキャッシュ外です: ${source.id}`);
  return path;
}

export function validateSourceRegistry() {
  if (sources.size !== registry.sources.length) throw Error('原本IDの重複');
  for (const source of registry.sources) {
    if (source.license !== 'CC0-1.0' || source.attributionRequired !== false || source.commercialUse !== true
      || source.redistributionAllowed !== true || !/^[a-f0-9]{64}$/.test(source.sha256)
      || !/^[a-f0-9]{40}$/.test(source.sourceCommit) || !source.author || !source.method
      || !source.licenseUrl?.startsWith('https://') || !source.termsUrl?.startsWith('https://')) {
      throw Error(`出典・条件が未確認の原本です: ${source.id}`);
    }
    const url = new URL(source.sourceUrl);
    if (url.hostname !== 'raw.githubusercontent.com' || url.protocol !== 'https:'
      || !url.pathname.includes(`/${source.sourceCommit}/`)) throw Error(`固定された公式配布URLではありません: ${source.id}`);
  }
  if (Object.keys(sceneSoundRecipes).sort().join() !== [...activities].sort().join()) throw Error('36場面のレシピが揃っていません');
  for (const [activity, recipe] of Object.entries(sceneSoundRecipes)) {
    if (recipe.takes.length !== 2) throw Error(`別takeがありません: ${activity}`);
    for (const take of recipe.takes) {
      if (take.seconds < .2 || take.seconds > 3.5 || take.hitAt < 0 || take.hitAt >= take.seconds || !take.layers.length
        || !Array.isArray(take.hitWindow) || take.hitWindow.length !== 2
        || take.hitWindow[0] < 0 || take.hitWindow[1] > take.seconds || take.hitWindow[1] - take.hitWindow[0] < .01) {
        throw Error(`音の尺と同期点を確認してください: ${activity}`);
      }
      for (const layer of take.layers) if (!sources.has(layer.source)) throw Error(`不明な原本です: ${layer.source}`);
    }
  }
}

async function prepareSources(folder, download) {
  validateSourceRegistry();
  for (const source of sources.values()) {
    const path = sourcePath(folder, source);
    if (!existsSync(path)) {
      if (!download) throw Error(`原本がありません: ${path}\n初回の取得は --download を明示してください。`);
      // curlに既存のHTTPS_PROXY・CA環境設定を引き継ぐ。Node fetchの直接接続は使わない。
      // 個人のcurl設定は読み込まず、HTTPSのみ・転送なし・30秒で取得。認証値は表示しない。
      const result = spawnSync('curl', ['--disable', '--fail', '--silent', '--show-error',
        '--max-time', '30', '--proto', '=https', '--no-location', '--max-redirs', '0',
        '--output', '-', '--url', source.sourceUrl], {
        maxBuffer: Math.max(1024 * 1024, source.bytes + 65536), timeout: 35000,
      });
      if (result.status !== 0) throw Error(`公式原本を取得できません: ${source.id} (curl ${result.error?.code ?? result.status})`);
      const data = result.stdout;
      if (data.length !== source.bytes || sha256(data) !== source.sha256) throw Error(`原本のハッシュが一致しません: ${source.id}`);
      mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, data);
    }
    const bytes = readFileSync(path);
    if (bytes.length !== source.bytes || sha256(bytes) !== source.sha256) throw Error(`原本が変更されています: ${source.id}`);
  }
}

function decode(folder, layer, cache) {
  const key = [layer.source, layer.highpass, layer.lowpass].join(':');
  if (cache.has(key)) return cache.get(key);
  const source = sources.get(layer.source);
  if (!source) throw Error(`不明な原本です: ${layer.source}`);
  const result = spawnSync('ffmpeg', ['-v', 'error', '-i', sourcePath(folder, source), '-vn', '-ac', '1', '-ar', `${sampleRate}`,
    '-af', `highpass=f=${layer.highpass}:p=2,lowpass=f=${layer.lowpass}:p=2`, '-f', 'f32le', '-'], { maxBuffer: 32 * 1024 * 1024 });
  if (result.status !== 0) throw Error(`ffmpegで整音できません: ${source.id}\n${result.stderr?.toString() ?? result.error}`);
  const data = new Float32Array(result.stdout.length / 4);
  for (let index = 0; index < data.length; index++) data[index] = result.stdout.readFloatLE(index * 4);
  cache.set(key, data); return data;
}

function clipSource(data, layer) {
  let first = Math.round(layer.start * sampleRate);
  if (layer.trim) {
    let peak = 0;
    for (const sample of data) peak = Math.max(peak, Math.abs(sample));
    // 冒頭の無音だけを除き、物音の立ち上がりを残すため3ms前から使う。
    while (first < data.length && Math.abs(data[first]) < peak * .035) first++;
    first = Math.max(0, first - Math.round(.003 * sampleRate));
  }
  const last = Math.min(data.length, first + Math.round(layer.seconds * sampleRate));
  if (last <= first) throw Error(`切り出し範囲に音がありません: ${layer.source}`);
  let peak = 0;
  for (let index = first; index < last; index++) peak = Math.max(peak, Math.abs(data[index]));
  if (peak < 1e-7) throw Error(`無音の切り出しです: ${layer.source}`);
  return { first, last, peak };
}

export function composeSceneSound(activity, variant = 0, { sourceDir = resolve(root, 'out/1106-sound-refresh/sources'), cache = new Map() } = {}) {
  const take = sceneSoundRecipes[activity]?.takes[variant];
  if (!take) throw Error(`未知の場面またはtake: ${activity}:${variant}`);
  const samples = new Float64Array(Math.round(take.seconds * sampleRate));
  for (const layer of take.layers) {
    const data = decode(sourceDir, layer, cache), clip = clipSource(data, layer);
    const at = Math.round(layer.at * sampleRate), count = Math.min(clip.last - clip.first, samples.length - at);
    for (let index = 0; index < count; index++) {
      const envelope = smooth(index / sampleRate / layer.attack) * smooth((count - 1 - index) / sampleRate / layer.release);
      samples[at + index] += data[clip.first + index] / clip.peak * layer.gain * envelope;
    }
  }
  let peak = 0, square = 0;
  for (const sample of samples) { peak = Math.max(peak, Math.abs(sample)); square += sample * sample; }
  if (!peak) throw Error(`音がない場面: ${activity}`);
  // 瞬間のピークと持続する音圧の両方を抑える。最終mixでは原音の声へさらにduckする。
  const gain = Math.min(.32 / peak, .075 / Math.sqrt(square / samples.length));
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(sampleRate, 24); wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(samples.length * 2, 40);
  for (let index = 0; index < samples.length; index++) wav.writeInt16LE(Math.round(samples[index] * gain * 32767), 44 + index * 2);
  return wav;
}

// 原本の先頭から何秒、という推測ではなく、整音後の主音の10ms窓を測って同期する。
// 複合音ではレシピの主動作窓を使い、直前の紙音などを同期点にすり替えない。
function measuredHitAt(wav, take) {
  const count = (wav.length - 44) / 2, width = Math.round(sampleRate * .01);
  const from = Math.max(0, Math.round(take.hitWindow[0] * sampleRate));
  const to = Math.min(count - width, Math.round(take.hitWindow[1] * sampleRate));
  let energy = 0, best = -1, position = from;
  for (let i = from; i < from + width; i++) energy += wav.readInt16LE(44 + i * 2) ** 2;
  for (let i = from; i <= to; i++) {
    if (energy > best) { best = energy; position = i; }
    if (i < to) energy += wav.readInt16LE(44 + (i + width) * 2) ** 2 - wav.readInt16LE(44 + i * 2) ** 2;
  }
  return Math.round((position + width / 2) / sampleRate * 1000000) / 1000000;
}

export async function buildSceneSounds({ sourceDir = resolve(root, 'out/1106-sound-refresh/sources'), download = false } = {}) {
  await prepareSources(sourceDir, download);
  const folder = resolve(root, 'public/sounds/scenes'), cache = new Map(), library = {};
  mkdirSync(folder, { recursive: true });
  for (const activity of activities) {
    const recipe = sceneSoundRecipes[activity];
    library[activity] = { anchorProgress: recipe.anchorProgress, description: recipe.description, takes: [] };
    for (let variant = 0; variant < recipe.takes.length; variant++) {
      const take = recipe.takes[variant], wav = composeSceneSound(activity, variant, { sourceDir, cache });
      const name = `${activity}${variant ? '-alt' : ''}.wav`;
      writeFileSync(resolve(folder, name), wav);
      let sourcePeak = 0;
      for (let index = 44; index < wav.length; index += 2) sourcePeak = Math.max(sourcePeak, Math.abs(wav.readInt16LE(index) / 32768));
      const sourceIds = [...new Set(take.layers.map(layer => layer.source))];
      // 元音と切り出しが同じなら別名でも同ID。場面名をハッシュに混ぜない。
      const sourceId = `edit:${sha256(JSON.stringify({ seconds: take.seconds, layers: take.layers.map(layer => ({ ...layer, source: sources.get(layer.source).sha256 })) }))}`;
      library[activity].takes.push({ file: `sounds/scenes/${name}`, seconds: (wav.length - 44) / 2 / sampleRate,
        hitAt: measuredHitAt(wav, take), sourceId, sourceIds, sourcePeak, sha256: sha256(wav), method: take.description });
    }
  }
  writeFileSync(resolve(root, 'scene-sound-library.mjs'), '// make-scene-sounds.mjsから生成。音色と尺を保持し、主動作へ等速で同期する。\n'
    + `export const sceneSoundLibrary = ${JSON.stringify(library, null, 2)};\n`);
  return library;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), index = args.indexOf('--source-dir');
  const sourceDir = index >= 0 ? args[index + 1] : undefined;
  if (index >= 0 && !sourceDir) throw Error('--source-dir に原本キャッシュを指定してください');
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--source-dir') { i++; continue; }
    if (args[i] !== '--download') throw Error(`不明な引数: ${args[i]}`);
  }
  const result = await buildSceneSounds({ sourceDir, download: args.includes('--download') });
  console.log(`${Object.keys(result).length}場面・72takeを公式CC0原本から整音しました。`);
}
