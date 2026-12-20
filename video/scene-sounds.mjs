import { activities } from './activity.mjs';
import { sceneAsset } from './scene-assets.mjs';
import { sceneSoundLibrary } from './scene-sound-library.mjs';

// 音色は尺に合わせて変えない。録音の主動作を、絵の主動作へ等速で合わせる。
export const SCENE_SOUND_PEAK = .35;
export const SCENE_SOUND_GAIN = .28;
const finite = value => typeof value === 'number' && Number.isFinite(value);
const smooth = value => { const p = Math.max(0, Math.min(1, value)); return p * p * (3 - 2 * p); };
const usableTake = (take, available) => take && typeof take.file === 'string' && available.has(take.file)
  && typeof take.sourceId === 'string' && take.sourceId.trim()
  && finite(take.seconds) && take.seconds > 0
  && finite(take.hitAt) && take.hitAt >= 0 && take.hitAt < take.seconds
  && finite(take.sourcePeak) && take.sourcePeak > 0 && take.sourcePeak <= 1;

export function sceneSoundCues(edit, files, onlyCue, library = sceneSoundLibrary) {
  const available = new Set(files.filter(file => file.sizeInBytes > 44).map(file => file.name));
  const occurrences = new Map(), sounds = [];
  let previousSource, previousFile, previousEnd = 0;
  // 子コンポーネントごとに選ぶと毎回take 1に戻る。全体で先に選び、最後に表示中の絵へ絞る。
  const cues = [...edit.remori ?? []].sort((a, b) => a.at - b.at);
  for (const cue of cues) {
    const entry = library[cue.activity];
    if (!activities.includes(cue.activity) || !cue.evidenceId || !cue.mediaId
      || !finite(cue.at) || !finite(cue.duration) || cue.at < 0 || cue.duration < .5
      || !finite(edit.duration) || cue.at + cue.duration > edit.duration + 1 / 30
      || !sceneAsset(cue.activity, files)
      || !entry || !finite(entry.anchorProgress) || entry.anchorProgress < 0 || entry.anchorProgress > 1
      || !Array.isArray(entry.takes)) continue;
    const takes = entry.takes.filter(take => usableTake(take, available));
    const count = occurrences.get(cue.activity) ?? 0;
    const candidates = takes.map((_, index) => takes[(index + count) % takes.length]);
    // 別名のファイルでも同じ切り出しなら同音として扱う。代替がない時は静かにする。
    const take = candidates.find(item => item.sourceId !== previousSource && item.file !== previousFile);
    if (!take) continue;
    const hitAt = cue.at + cue.duration * entry.anchorProgress;
    const sourceAt = hitAt - take.hitAt;
    const at = Math.max(cue.at, sourceAt, previousEnd);
    const end = Math.min(cue.at + cue.duration, sourceAt + take.seconds, edit.duration);
    // 壊れた保存済み構成でもSEを重ねず、主動作を切り落とした音は鳴らさない。
    if (at > hitAt || end <= at || end < hitAt) continue;
    sounds.push({ cue, activity: cue.activity, at, duration: end - at, file: take.file,
      sourceId: take.sourceId, sourceSeconds: take.seconds, sourcePeak: take.sourcePeak,
      trimBefore: at - sourceAt, hitAt, playbackRate: 1 });
    occurrences.set(cue.activity, count + 1);
    previousSource = take.sourceId;
    previousFile = take.file;
    previousEnd = end;
  }
  return sounds.filter(sound => !onlyCue || sound.cue === onlyCue).map(({ cue: _cue, ...sound }) => sound);
}

// 声のための空白は保つ。元の動画の音量が分からない時はSEを鳴らさない。
// BGMの「音楽なし」とSEは別だが、その時にも原音保護を外さない。
export function sceneSoundVolumeAt(edit, sound, seconds, fps) {
  // 再生はフレーム境界へ丸められる。丸め前の開始時刻で判定すると、
  // 先頭の1フレームが消え、短いシャッターや鈴の打点まで失われる。
  const framed = finite(fps) && fps > 0;
  const at = framed ? Math.round(sound.at * fps) / fps : sound.at;
  const end = framed ? Math.round((sound.at + sound.duration) * fps) / fps : sound.at + sound.duration;
  const trimBefore = framed ? Math.round(sound.trimBefore * fps) / fps : sound.trimBefore;
  if (!finite(seconds) || seconds < at || seconds >= end
    || !finite(sound.sourcePeak) || sound.sourcePeak <= 0 || sound.sourcePeak > 1) return 0;
  const normalGain = Math.min(SCENE_SOUND_GAIN, .098 / sound.sourcePeak);
  let gain = normalGain;
  const envelope = (at, duration) => seconds < at ? smooth((seconds - at + .12) / .12)
    : seconds <= at + duration ? 1 : 1 - smooth((seconds - at - duration) / .24);
  for (const audio of edit.audio ?? []) {
    const amount = envelope(audio.at, audio.to - audio.from);
    if (!amount) continue;
    const duck = edit.music?.ducks?.find(item => item.at <= audio.at + 1 / 30
      && item.at + item.duration >= audio.at + audio.to - audio.from - 1 / 30);
    const rms = duck?.originalRmsDb;
    // 環境音と読めても、小さな声の聞き逃しはあり得る。どの原音にも同じ余裕を残す。
    const originalGain = finite(audio.volume) ? Math.max(0, Math.min(1, audio.volume)) : 0;
    const quiet = finite(rms) ? Math.min(.08, originalGain * 10 ** ((rms - 18) / 20) / sound.sourcePeak) : 0;
    gain = Math.min(gain, normalGain + (quiet - normalGain) * amount);
  }
  for (const caption of edit.captions ?? []) {
    gain = Math.min(gain, normalGain * (1 - envelope(caption.at, caption.duration)));
  }
  // 納品音源自体のfadeを使い、自然な打音を二重に削らない。
  // 場面の境界で録音を途中から/途中まで使う時だけ、切断をなじませる。
  const attack = trimBefore > 0 ? smooth((seconds - at) / .025) : 1;
  const cutsTail = finite(sound.sourceSeconds) && sound.trimBefore + sound.duration < sound.sourceSeconds - 1 / 48000;
  const release = cutsTail ? smooth((end - seconds) / Math.min(.04, (end - at) / 4)) : 1;
  return Math.max(0, gain * attack * release);
}
