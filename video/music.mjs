// 自作曲の音量。描画と測定で同じ包絡線を使う。原音の直前から下げ、終わってから戻す。
export const MUSIC_CHOICES = ['warm', 'bright', 'calm', 'none'];
export function normalizeMusic(value) { return MUSIC_CHOICES.includes(value) ? value : 'warm'; }
export function musicTrack(value) {
  return { warm: 'sounds/memory-thread.wav', bright: 'sounds/memory-bright.wav', calm: 'sounds/memory-calm.wav', none: null }[normalizeMusic(value)];
}

export function musicVolumeAt(edit, seconds) {
  if (!edit.music) return 0;
  // 保存済み動画は音源と包絡を変えない。新しい曲だけ、環境音の下でも音楽の流れを保つ。
  if (edit.music.mixVersion === 2) {
    if (seconds <= 0 || seconds >= edit.duration) return 0;
    const { volume, ducks = [], attack, release, swell } = edit.music;
    const smooth = value => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };
    const envelope = (at, duration) => seconds < at ? smooth((seconds - at + attack) / attack)
      : seconds <= at + duration ? 1 : 1 - smooth((seconds - at - duration) / release);
    const base = swell ? volume + (swell.volume - volume) * envelope(swell.at, swell.duration) : volume;
    let gain = base;
    for (const duck of ducks) gain = Math.min(gain, base + (duck.volume - base) * envelope(duck.at, duck.duration));
    return Math.max(0, gain * smooth(seconds / .4) * smooth((edit.duration - seconds) / .8));
  }
  const { volume, ducks = [] } = edit.music;
  let gain = volume;
  for (const duck of ducks) {
    const start = duck.at, end = start + duck.duration;
    let amount = 0;
    if (seconds >= start && seconds < end) amount = 1;
    else if (seconds >= start - .2 && seconds < start) amount = (seconds - (start - .2)) / .2;
    else if (seconds >= end && seconds < end + .35) amount = 1 - (seconds - end) / .35;
    gain = Math.min(gain, volume + (duck.volume - volume) * amount);
  }
  return Math.max(0, gain * Math.min(1, seconds / .25, (edit.duration - seconds) / .4));
}
