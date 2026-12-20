// REMORI向けの自作音源。外部録音・サンプル・既存曲は使用しない。
// node video/make-music.mjs で同じ90秒のWAVを再生成できる。音高、拍、倍音を直接合成する。
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const rate = 22050, seconds = 90, frames = rate * seconds;
const samples = new Float64Array(frames);
const notes = [62, 69, 74, 66, 71, 69, 64, 66, 62, 66, 69, 74, 71, 66, 64, 69];
const add = (start, midi, level, decay) => {
  const hz = 440 * 2 ** ((midi - 69) / 12);
  const length = Math.min(Math.round(decay * 7 * rate), frames - Math.round(start * rate));
  for (let i = 0; i < length; i++) {
    const t = i / rate, envelope = (1 - Math.exp(-t * 110)) * Math.exp(-t / decay);
    samples[Math.round(start * rate) + i] += level * envelope * (Math.sin(2 * Math.PI * hz * t) + .24 * Math.sin(2 * Math.PI * hz * 2 * t) + .06 * Math.sin(2 * Math.PI * hz * 3 * t));
  }
};
for (let b = 0; b < seconds * 2; b++) {
  add(b / 2, notes[b % notes.length], b % 4 === 0 ? .2 : .11, .38);
  if (b % 4 === 0) add(b / 2, [38, 43, 47, 45][Math.floor(b / 8) % 4], .12, 1.3);
}
const peak = samples.reduce((m, n) => Math.max(m, Math.abs(n)), 0);
const wav = Buffer.alloc(44 + frames * 2);
wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(frames * 2, 40);
let square = 0;
for (let i = 0; i < frames; i++) {
  const tail = Math.min(1, (frames - i) / rate);
  const sample = samples[i] / peak * .65 * tail;
  square += sample * sample;
  wav.writeInt16LE(Math.trunc(sample * 32767), 44 + i * 2);
}
const folder = new URL('./public/sounds/', import.meta.url);
mkdirSync(folder, { recursive: true });
writeFileSync(new URL('memory-walk.wav', folder), wav);
console.log(JSON.stringify({ file: fileURLToPath(new URL('memory-walk.wav', folder)), seconds, bpm: 120, sampleRate: rate, peak: .65, rmsDb: 20 * Math.log10(Math.sqrt(square / frames)), externalSamples: false }, null, 2));
