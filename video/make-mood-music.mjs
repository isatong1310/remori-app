// REMORIの「軽やか」「静か」。旋律・和音・音色をこのファイルで作り、外部音源を使わない。
// node video/make-mood-music.mjs で90秒のPCMを再生成する。既存曲は上書きしない。
import { mkdirSync, writeFileSync } from 'node:fs';

const rate = 22050, seconds = 90, length = rate * seconds, tau = Math.PI * 2;
const smooth = value => { const n = Math.max(0, Math.min(1, value)); return n * n * (3 - 2 * n); };
const folder = new URL('./public/sounds/', import.meta.url);
mkdirSync(folder, { recursive: true });

function compose(mood) {
  const samples = new Float64Array(length);
  function note(at, midi, duration, level, kind) {
    const start = Math.round(at * rate), count = Math.min(Math.round(duration * rate), length - start);
    const hz = 440 * 2 ** ((midi - 69) / 12);
    for (let i = 0; i < count; i++) {
      const t = i / rate, phase = tau * hz * t;
      let tone, envelope;
      if (kind === 'pad') {
        envelope = smooth(t / .7) * smooth((duration - t) / 1.4);
        tone = Math.sin(phase) + .1 * Math.sin(phase * 2 + .12 * Math.sin(t * tau * .35));
      } else if (kind === 'mallet') {
        envelope = smooth(t / .009) * Math.exp(-t / .32) * smooth((duration - t) / .08);
        tone = Math.sin(phase) + .24 * Math.sin(phase * 3) * Math.exp(-t / .07);
      } else if (kind === 'pluck') {
        envelope = smooth(t / .008) * Math.exp(-t / .16) * smooth((duration - t) / .05);
        tone = Math.sin(phase) + .28 * Math.sin(phase * 2) + .09 * Math.sin(phase * 4);
      } else if (kind === 'piano') {
        envelope = smooth(t / .02) * Math.exp(-t / 1.5) * smooth((duration - t) / .6);
        tone = Math.sin(phase) + .14 * Math.sin(phase * 2) * Math.exp(-t / .6) + .04 * Math.sin(phase * 3);
      } else {
        envelope = smooth(t / .04) * Math.exp(-t / .7) * smooth((duration - t) / .2);
        tone = Math.sin(phase) + .07 * Math.sin(phase * 2);
      }
      samples[start + i] += tone * envelope * level;
    }
  }
  if (mood === 'bright') {
    // 120 BPMの短い木琴と弦のかけ合い。4小節ごとに音域と休符を変える。
    const chords = [[48, 55, 60, 64, 67], [45, 52, 57, 60, 64], [53, 60, 65, 69, 72], [55, 62, 67, 69, 74]];
    const phrases = [[72, 76, 79, null, 76, 74, 72, null], [69, null, 72, 76, 74, null, 72, 69],
      [77, 79, null, 81, 79, 77, null, 76], [74, null, 79, 76, 74, 72, null, 67]];
    for (let bar = 0; bar * 4 < seconds; bar++) {
      const at = bar * 4, chord = chords[bar % 4];
      chord.slice(1, 4).forEach(midi => note(at, midi, 5, .025, 'pad'));
      for (let beat = 0; beat < 8; beat++) {
        note(at + beat * .5, chord[beat % 2 ? 1 : 0] - 12, .7, beat % 2 ? .04 : .065, 'bass');
        note(at + beat * .5 + .25, chord[2 + beat % 3], .5, .032, 'pluck');
        const midi = phrases[bar % 4][beat];
        if (midi !== null) note(at + beat * .5, midi + (Math.floor(bar / 4) % 2 && beat === 0 ? 12 : 0), 1.1, beat % 4 === 0 ? .09 : .062, 'mallet');
      }
    }
  } else {
    // 同じ拍の半分の速さで、音を置いて余韻を待つ。高い旋律を連打しない。
    const chords = [[48, 55, 62, 64], [45, 52, 59, 60], [41, 53, 57, 64], [43, 55, 62, 65]];
    const phrases = [[67, 64, null, 62], [64, null, 60, 59], [65, 64, null, 60], [62, null, 67, 65]];
    for (let bar = 0; bar * 8 < seconds; bar++) {
      const at = bar * 8, chord = chords[bar % 4];
      chord.forEach((midi, i) => note(at + i * .08, midi, 9.4, i === 0 ? .036 : .045, 'pad'));
      note(at + .35, chord[0], 6.5, .08, 'piano');
      for (const [beat, midi] of phrases[bar % 4].entries()) if (midi !== null) {
        note(at + .5 + beat * 2, midi, 4.2, .075, 'piano');
        note(at + .72 + beat * 2, midi + 12, 3.5, .014, 'piano');
      }
    }
  }
  // 両曲とも既存ミックスの上限0.65へ。原音のduckを曲の種類で弱めない。
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  const wav = Buffer.alloc(44 + length * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(length * 2, 40);
  for (let i = 0; i < length; i++) {
    const time = i / rate;
    const value = samples[i] / peak * .65 * smooth(time / .15) * smooth((seconds - time) / .7);
    wav.writeInt16LE(Math.trunc(value * 32767), 44 + i * 2);
  }
  writeFileSync(new URL(`memory-${mood}.wav`, folder), wav);
}
compose('bright');
compose('calm');
