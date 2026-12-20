// REMORI用に音高・和音・旋律をここで記述した自作曲。外部録音・サンプル・既存曲を使わない。
// node video/make-thread-music.mjs で同じPCMを再生成する。旧memory-walk.wavは上書きしない。
import { writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const rate = 22050, seconds = 90, count = rate * seconds;
const samples = new Float64Array(count), tau = Math.PI * 2;
const smooth = n => { const t = Math.max(0, Math.min(1, n)); return t * t * (3 - 2 * t); };
function note(at, midi, duration, level, kind) {
  const start = Math.round(at * rate), length = Math.min(Math.round(duration * rate), count - start);
  const hz = 440 * 2 ** ((midi - 69) / 12);
  for (let n = 0; n < length; n++) {
    const t = n / rate, phase = tau * hz * t;
    // パッドは遅い立ち上がりと重なりで支える。旋律は丸い倍音で、声の上を占めない。
    const envelope = kind === 'pad' ? smooth(t / .42) * smooth((duration - t) / 1.1)
      : kind === 'bass' ? smooth(t / .12) * smooth((duration - t) / .65)
        : smooth(t / .025) * Math.exp(-t / .75) * smooth((duration - t) / .2);
    const tone = Math.sin(phase) + (kind === 'melody' ? .18 : .08) * Math.sin(phase * 2)
      + (kind === 'melody' ? .045 : .02) * Math.sin(phase * 3);
    samples[start + n] += level * envelope * tone;
  }
}
const chords = [[50, 57, 61, 64], [55, 59, 62, 66], [47, 54, 57, 62], [52, 57, 59, 64],
  [50, 54, 57, 64], [55, 57, 62, 66], [47, 54, 59, 62], [45, 52, 59, 61]];
const phrases = [[69, null, 74, 73, 69, 66, null, 64], [66, 69, null, 71, 74, null, 69, 66],
  [66, null, 62, 64, 69, 66, null, 62], [64, 66, 69, null, 71, 69, null, 64],
  [74, null, 73, 69, 66, null, 64, 66], [69, 71, null, 74, 78, 74, null, 71],
  [74, 71, null, 69, 66, 64, null, 62], [64, null, 66, 69, 73, null, 69, 66]];
for (let bar = 0; bar * 4 < seconds; bar++) {
  const at = bar * 4, chord = chords[bar % chords.length];
  for (const [i, midi] of chord.entries()) note(at, midi, 5.1, i === 0 ? .035 : .052, 'pad');
  note(at, chord[0] - 12, 4.6, .05, 'bass');
  // 半拍ごとに打ち続けず、語りの入る余白を旋律だけに作る。下の和音は連続している。
  for (const [beat, midi] of phrases[bar % phrases.length].entries()) if (midi !== null) {
    note(at + beat * .5, midi, 2.2, beat % 4 === 0 ? .078 : .052, 'melody');
  }
}
const rawPeak = samples.reduce((peak, n) => Math.max(peak, Math.abs(n)), 0);
const wav = Buffer.alloc(44 + count * 2);
wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(count * 2, 40);
let square = 0, peak = 0;
const windows = [], windowSize = rate / 10;
let windowSquare = 0;
for (let i = 0; i < count; i++) {
  const faded = samples[i] / rawPeak * .65 * smooth((i / rate) / .15) * smooth((seconds - i / rate) / .7);
  const pcm = Math.trunc(faded * 32767), sample = pcm / 32768;
  wav.writeInt16LE(pcm, 44 + i * 2);
  square += sample * sample; windowSquare += sample * sample; peak = Math.max(peak, Math.abs(sample));
  if ((i + 1) % windowSize === 0) { windows.push(20 * Math.log10(Math.sqrt(windowSquare / windowSize))); windowSquare = 0; }
}
const folder = new URL('./public/sounds/', import.meta.url);
mkdirSync(folder, { recursive: true });
writeFileSync(new URL('memory-thread.wav', folder), wav);
const report = { file: 'sounds/memory-thread.wav', generator: 'video/make-thread-music.mjs', seconds, bpm: 120, sampleRate: rate,
  channels: 1, bitDepth: 16, externalSamples: false, peak, peakDb: 20 * Math.log10(peak), rmsDb: 20 * Math.log10(Math.sqrt(square / count)),
  minimum100msRmsDbExcludingEdgeSecond: Math.min(...windows.slice(10, -10)),
  quiet100msWindowsBelowMinus40DbExcludingEdges: windows.slice(10, -10).filter(db => db < -40).length,
  sha256: createHash('sha256').update(wav).digest('hex') };
writeFileSync(new URL('memory-thread.json', folder), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
