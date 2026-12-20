// 同じ素材帳から、確かな原文・読み取った区間・時刻だけを編集へ渡す。
import { mediaRuns } from './visual-runs.mjs';
import { activities, activityForMedia, sceneActivityBudget, limitSceneActivities } from './activity.mjs';
import { musicTrack, normalizeMusic } from './music.mjs';
import { CONTENT_SECONDS_LIMIT } from './film-timing.mjs';
const motions = ['in', 'out', 'left', 'right', 'detail', 'hold'];
const finite = n => typeof n === 'number' && Number.isFinite(n);
const clamp = (n, min, max, fallback = min) => Math.min(max, Math.max(min, finite(n) ? n : fallback));
const frame = n => Math.round(n * 30) / 30;
const beat = n => Math.round(n * 2) / 2;
const object = v => !!v && typeof v === 'object' && !Array.isArray(v);
const point = p => ({ x: clamp(p?.x, 0, 1, .5), y: clamp(p?.y, 0, 1, .5) });
const trusted = book => (Array.isArray(book?.items) ? book.items : []).filter(i => i && typeof i.text === 'string' && i.sure === true && !i.retired && !i.supersededBy);
const plain = text => typeof text === 'string' ? text.trim() : '';
const chars = text => [...text].length;
const textOf = (items, kind) => plain(items.find(i => i.kind === kind && i.source === 'registration')?.text).slice(0, 120);
// 原文を確かめる。表示時間の都合では捨てず、全文を順に読める時間を後で組む。
const sentenceOf = (items, value, max, mediaId) => {
  const text = plain(value);
  if (!text || chars(text) > max || /\[\[/u.test(text)) return '';
  return items.some(i => i.source === 'owner' && (!mediaId || i.mediaId === mediaId)
    && (plain(i.text) === text || (i.text.match(/[^。！？!?\n]+[。！？!?]?/gu) ?? []).some(s => plain(s) === text))) ? text : '';
};
const lengthOf = (m, clip) => clamp(m.duration_sec ?? clip?.durationSec, 1 / 30, 30, 4);
const readingOf = (reading, m) => m.kind === 'video' ? reading?.clips?.[m.id] : reading?.photos?.[m.id];
// 人数が未知なら、人がいないとは扱わない。人数と説明が食い違う写真も守る。
export function artMayOverlap(book, mediaId) {
  const photo = book?.reading?.photos?.[mediaId];
  if (photo?.sure !== true || photo.people !== 0) return false;
  const description = [photo.what, photo.label, photo.detail?.what].filter(value => typeof value === 'string').join('。');
  if (!description.trim()) return false;
  if (/人|少年|少女|子ども|子供|赤ちゃん|男性|女性|男の子|女の子|顔|自撮り|客|運転手|\b(?:people|person|persons|boy|girl|man|men|woman|women|child|children|baby|face|portrait|crowd|driver|passenger)\b/iu.test(description)) return false;
  return !(book?.items ?? []).some(item => item.source === 'reading' && item.mediaId === mediaId && (item.sure !== true || item.retired || item.supersededBy));
}

export function editContext(book, media) {
  const items = trusted(book);
  return JSON.stringify({ note: 'finish_cooking.editingへ編集案。文は作らず素材IDと順番・区間を選ぶ。動画は元音と同じ時刻。本人の一文はその素材の下の帯へ。数値は秒。',
    media: media.slice(0, 20).map(m => {
      const clip = book?.reading?.clips?.[m.id], photo = book?.reading?.photos?.[m.id];
      return { id: m.id, kind: m.kind, duration: m.duration_sec ?? clip?.durationSec ?? null,
        best: clip?.sure ? clip.best : null, scene: photo?.sure ? photo.what : null,
        captions: items.filter(i => i.mediaId === m.id).map(({ id, kind, source, text, from, to }) => ({ id, kind, source, text, from, to })) };
    }) });
}

// ページをつないだ文字列は原文と完全に同じ。省略・要約・文意の作り直しをしない。
export function wordPages(text, capacity = 24) {
  // 文字数で語を割らない。助詞・活用の末尾も前の語へ付け、短い末尾だけのページを避ける。
  const units = [], pages = [];
  for (const { segment, isWordLike } of new Intl.Segmenter('ja', { granularity: 'word' }).segment(text)) {
    const suffix = /^(?:[ぁ-ゖ]{1,2}|られる|られた|ている|ていた|だった|ません|ました|でした|でしょう|かもしれない|けれど|けれども)$/u.test(segment);
    if (units.length && (/^[「『（(]$/u.test(units.at(-1)) || ((!isWordLike || suffix) && !/^[「『（(]$/u.test(segment)))) units[units.length - 1] += segment;
    else units.push(segment);
  }
  while (units.length) {
    const remaining = units.reduce((sum, unit) => sum + chars(unit), 0);
    if (remaining <= capacity) { pages.push(units.join('')); break; }
    const target = Math.ceil(remaining / Math.ceil(remaining / capacity));
    let used = 0, count = 0;
    for (const unit of units) {
      if (count && used + chars(unit) > capacity) break;
      used += chars(unit); count++;
      if (used >= target || (used >= target * .7 && /[。！？!?\n]$/u.test(unit))) break;
    }
    pages.push(units.splice(0, Math.max(1, count)).join(''));
  }
  return pages;
}
const readingSeconds = text => Math.ceil((chars(text) / 8 + .65) * 2) / 2;

export function videoPreferences(value) {
  return { pace: ['natural', 'brisk', 'gentle'].includes(value?.pace) ? value.pace : 'natural',
    length: ['auto', 'short', 'full'].includes(value?.length) ? value.length : 'auto',
    ...(value?.music !== undefined ? { music: normalizeMusic(value.music) } : {}) };
}

export function buildEditPlan({ book, media, raw, quote = '', keepQuote = '', peakMediaId = null, insightConfirmed = false, insightLabel = '', insightSentence = '', preferences }) {
  const preference = videoPreferences(preferences);
  const paceFactor = { natural: 1, brisk: .8, gentle: 1.2 }[preference.pace];
  const lengthFactor = { auto: 1, short: .8, full: 1.25 }[preference.length];
  const items = trusted(book), reading = book?.reading;
  const usable = media.filter(m => ['photo', 'video'].includes(m.kind)).slice(0, 20);
  if (usable.filter(m => m.kind === 'video').length > 3) throw Error('動画は3本まで。許容範囲を超えた入力は素材を黙って落とさず拒否する');
  const byId = new Map(usable.map(m => [m.id, m]));
  const goodRaw = object(raw) && Array.isArray(raw.shots) && raw.shots.length > 0 && raw.shots.length <= 20
    && raw.shots.every(s => object(s) && byId.has(s.mediaId));
  const selected = [], seen = new Set();
  for (const spec of goodRaw ? raw.shots : []) if (!seen.has(spec.mediaId)) { selected.push(spec); seen.add(spec.mediaId); }
  for (const m of usable) if (!seen.has(m.id)) selected.push({ mediaId: m.id });
  const ownerPeak = items.find(i => i.kind === 'peak' && i.source === 'owner' && byId.has(i.mediaId))?.mediaId;
  const peakId = ownerPeak ?? (byId.has(peakMediaId) ? peakMediaId : selected.at(-1)?.mediaId);
  const ownerSelections = items.filter(i => i.kind === 'peak' && i.source === 'owner' && byId.has(i.mediaId));
  const emphasized = new Set(ownerSelections.map(i => i.mediaId).filter(id => id !== peakId));
  // 後から話題に選んだ場面も、ただ映るだけにしない。最初の山場は保ち、その手前で見せる。
  const ordered = [...selected.filter(s => s.mediaId !== peakId && !emphasized.has(s.mediaId)), ...selected.filter(s => emphasized.has(s.mediaId)), ...selected.filter(s => s.mediaId === peakId)];
  // 動きが確かに読めた素材から始める。山場は最後に残す。
  const energetic = ordered.findIndex(s => {
    const m = byId.get(s.mediaId), c = reading?.clips?.[m.id];
    return m.kind === 'video' && m.id !== peakId && !emphasized.has(m.id) && c?.sure && (c.moments ?? []).some(x => x.sure && x.energy >= 3);
  });
  if (energetic > 0) ordered.unshift(...ordered.splice(energetic, 1));
  const plan = { version: 2, presentationVersion: 6, fps: 30, source: goodRaw ? 'ai' : 'fallback', duration: 0, preferences: preference,
    opening: { title: textOf(items, 'title'), who: textOf(items, 'who'), where: textOf(items, 'where'), when: textOf(items, 'when'), duration: 4 },
    shots: [], audio: [], captions: [], texts: [], remori: [], quiet: { at: 0, duration: 0 },
    quote: { at: 0, duration: 0, text: '' }, ending: { at: 0, duration: 0, text: '' },
    music: { file: musicTrack(preference.music) ?? 'sounds/memory-thread.wav', bpm: 120, volume: .55, underOriginal: .045, mixVersion: 2, attack: .6, release: .9, ducks: [] } };
  let at = 0, photoIndex = 0;
  const durationBudget = sceneActivityBudget();
  for (const [index, spec] of ordered.entries()) {
    const m = byId.get(spec.mediaId), peak = m.id === peakId, emphasis = emphasized.has(m.id), read = readingOf(reading, m);
    const clip = m.kind === 'video' && read?.sure ? read : null;
    const photo = m.kind === 'photo' && read?.sure ? read : null;
    const room = lengthOf(m, clip);
    const best = clip?.best && finite(clip.best.from) && finite(clip.best.to) && clip.best.to > clip.best.from
      ? { from: clamp(clip.best.from, 0, room - 1 / 30), to: clamp(clip.best.to, 1 / 30, room) } : { from: 0, to: room };
    const moments = (clip?.moments ?? []).filter(x => x.sure && finite(x.from) && finite(x.to) && x.to > best.from && x.from < best.to);
    const moment = [...moments].sort((a, b) => b.energy - a.energy)[0];
    // bestの中の動きの立ち上がりを少し前から見せる。顔の推定座標で切り取らない。
    const suggestedFrom = moment ? Math.max(best.from, Math.min(moment.from - .3, best.to - (peak ? 5 : 3))) : best.from;
    const from = m.kind === 'video' ? frame(clamp(spec.from, best.from, Math.max(best.from, best.to - 1 / 30), suggestedFrom)) : 0;
    const requestedEnd = m.kind === 'video' ? clamp(spec.to, from + 1 / 30, best.to, best.to) : 0;
    const energy = photo?.energy ?? Math.max(0, ...(clip?.moments ?? []).filter(x => x.sure).map(x => x.energy));
    const first = index === 0, last = index === ordered.length - 1;
    const illustrated = activityForMedia(book, m.id, m.kind === 'video' ? { from, to: requestedEnd } : undefined, durationBudget.excluded());
    if (illustrated) durationBudget.use(illustrated.activity);
    const target = first || last ? 4 : energy >= 4 ? 1.5 : energy <= 2 ? 3 : 2;
    // 写真は拍へ。動画は音を壊さないことを優先し、切れる余裕のある区間だけ拍へ寄せる。
    const available = m.kind === 'video' ? Math.max(1 / 30, requestedEnd - from) : 4;
    const desired = m.kind === 'video' ? Math.min(available, (peak ? 5 : emphasis || first ? 4 : 3) * lengthFactor * (peak || emphasis || first ? 1 : paceFactor))
      : first ? 4 : peak || emphasis ? clamp(4 * lengthFactor, 3.5, 5) : illustrated ? clamp(3.5 * paceFactor * lengthFactor, 2.5, 4.5) : clamp(clamp(spec.duration, 1.5, 3, target) * paceFactor * lengthFactor, 1.5, 4.5);
    let duration = m.kind === 'video' ? Math.min(available, Math.max(.5, Math.floor(desired * 2) / 2)) : beat(desired);
    duration = frame(Math.max(1 / 30, duration));
    const motion = m.kind === 'video' ? 'hold' : peak ? 'out' : energy >= 4 ? ['left', 'right'][photoIndex++ % 2] : energy <= 2 ? 'hold' : ['in', 'out'][photoIndex++ % 2];
    // 読み取りの座標は実物とのずれが大きい。新規構成も全体を中央に収め、未検証の細部へ寄らない。
    const focus = point(null);
    // 会話から別の一文を自動で足さない。最終確認で直した言葉と、訂正前の台詞が共存するのを防ぐ。
    const caption = '';
    const shot = { mediaId: m.id, kind: m.kind, at: frame(at), duration, from, to: m.kind === 'video' ? frame(from + duration) : 0,
      motion, focus, caption, captionKind: caption ? 'owner' : 'none', peak, emphasis, energy,
      allowArtOverlap: m.kind === 'photo' && artMayOverlap(book, m.id),
      selectionIds: ownerSelections.filter(i => i.mediaId === m.id).map(i => i.id),
      palette: photo?.colors?.filter(c => /^#[0-9a-f]{6}$/iu.test(c)).slice(0, 2) ?? [],
      readingLabel: read?.sure && chars(read.label ?? '') <= 24 ? plain(read.label) : '',
      readingBasis: { interval: clip ? best : null, moment: moment ? { from: moment.from, to: moment.to, energy: moment.energy } : null, energy: finite(energy) ? energy : null },
      ...(clip && finite(clip.sharp_at) ? { sharpAt: clamp(clip.sharp_at, from, from + duration - 1 / 30) } : {}) };
    plan.shots.push(shot); at = frame(at + duration);
    // 原音は画と同じ区間を一度だけ。写真の下へ延長せず、BGMに渡す。
    if (m.kind === 'video' && read?.hasAudio === true) {
      const cue = { mediaId: m.id, at: shot.at, from: shot.from, to: shot.to, volume: 1, role: 'sync' };
      plan.audio.push(cue);
      // 読み取り係が測った原音の0.5秒RMSを使う。BGMの最大振幅0.65を上限として、静かな声よりも12dB下へ。
      const levels = (Array.isArray(read.volume) ? read.volume : []).filter(v => finite(v.at) && finite(v.db)
        && v.at < shot.to && v.at + .5 > shot.from && v.db > -80).map(v => v.db);
      const originalRmsDb = levels.length ? Math.min(...levels) : null;
      // 声がないと確かめられた環境音だけは、曲を消えたように聞こえるまで下げない。
      // speech未取得・読み取り不確か・確かな発話原文のどれかがあれば、静かな声を優先する。
      const environment = read.sure === true && Array.isArray(read.speech) && read.speech.length === 0
        && !items.some(i => i.kind === 'sound' && i.mediaId === m.id && plain(i.text));
      const volume = environment ? .20 : originalRmsDb === null ? .015 : Math.min(.045, 10 ** ((originalRmsDb - 12) / 20) / .65);
      plan.music.ducks.push({ at: shot.at, duration: shot.duration, volume, originalRmsDb, kind: environment ? 'environment' : 'voice-or-unknown' });
      for (const s of items.filter(i => i.kind === 'sound' && i.mediaId === m.id && (i.source === 'reading' || (i.source === 'owner' && i.confirms)) && finite(i.from) && finite(i.to))) {
        if (s.from < cue.from || s.to > cue.to || s.to <= s.from || chars(s.text) > 80) continue;
        plan.captions.push({ at: frame(cue.at + s.from - cue.from), duration: frame(s.to - s.from), text: s.text, kind: 'speech' });
      }
    }
  }
  const keep = sentenceOf(items, keepQuote, 60), ownQuote = sentenceOf(items, quote, 120);
  const insight = insightConfirmed === true && chars(plain(insightSentence)) <= 120 ? plain(insightSentence) : '';
  // 長い説明を動画で再読させない。本人が同じカードでyesした見出しを使い、全文は記録に保つ。
  const insightDisplay = insight && chars(plain(insightLabel)) <= 20 && plain(insightLabel) ? plain(insightLabel) : insight;
  // 単独写真を無言で複製しない。結びは共通の3秒へ渡す。
  // 短い動画だけ、登録を読める分の静止を添える（原音は繰り返さない）。
  const last = plan.shots.at(-1);
  if (last && last.kind !== 'photo' && at < 6 && ordered.length === 1) {
      const hold = frame(Math.min(4, 6 - at));
      plan.shots.push({ ...last, kind: 'freeze', at, duration: hold, from: 0, to: 0, freezeAt: Math.max(0, last.to - 1 / 30), motion: 'in', caption: '', captionKind: 'none' });
      at = frame(at + hold);
  }
  const originalShots = [...plan.shots];
  const textShots = [];
  function placeWords(anchor, text, kind, label = '') {
    if (!anchor || !text) return;
    // 画面幅が3行分ある短文を、24字の都合だけで二度の登場に分けない。
    const pages = wordPages(text, 36);
    let previous = anchor;
    for (const [part, page] of pages.entries()) {
      const needed = Math.max(2.5, readingSeconds(page));
      // 本人の引用は対応素材へ。確認と結びは、選んだ素材を見返す動くアルバムにする。
      const backdrop = anchor;
      // 冒頭の登録、映像内の声とは同時に読ませない。足りない動画は再生せず静止を添える。
      const available = kind === 'owner' && backdrop === anchor && part === 0 && previous === anchor && !textShots.some(entry => entry.shot === anchor)
        && anchor.at >= plan.opening.duration && (anchor.kind === 'photo' || (anchor.kind === 'video' && anchor.duration >= needed && !plan.captions.some(c => c.at < anchor.at + anchor.duration && c.at + c.duration > anchor.at)));
      let shot = anchor;
      if (available) { if (shot.kind === 'photo') shot.duration = Math.max(shot.duration, needed); }
      else {
        shot = { ...backdrop, kind: backdrop.kind === 'video' || backdrop.kind === 'freeze' ? 'freeze' : 'photo', duration: needed,
          from: 0, to: 0, freezeAt: backdrop.sharpAt ?? backdrop.freezeAt ?? Math.max(0, backdrop.to - 1 / 30),
          motion: part % 2 ? 'in' : 'out', caption: '', captionKind: 'none', reflection: kind,
          ...(kind === 'insight' || kind === 'keep' ? { presentation: 'album' } : {}) };
        plan.shots.splice(plan.shots.indexOf(previous) + 1, 0, shot);
      }
      shot.caption = ''; shot.captionKind = 'none';
      if (kind === 'insight' || kind === 'keep') shot.presentation = 'album';
      textShots.push({ shot, text: page, fullText: text, kind, part, parts: pages.length, label });
      previous = shot;
    }
  }
  // 山場の言葉は対応する素材へ戻す。最後の素材と違っていても消さない。
  if (ownQuote && ownQuote !== keep) {
    const owner = items.find(i => i.source === 'owner' && i.mediaId && sentenceOf([i], ownQuote, 120, i.mediaId));
    const anchor = plan.shots.find(s => s.mediaId === owner?.mediaId && s.kind !== 'freeze') ?? plan.shots.find(s => s.peak);
    placeWords(anchor, ownQuote, 'owner');
  }
  // 本人がyesした同じ原文だけ。AIのfinish入力にあるラベルだけでは復活させない。
  if (insightDisplay) placeWords(plan.shots.at(-1), insightDisplay, 'insight');
  if (keep) placeWords(plan.shots.at(-1), keep, 'keep');
  // 冒頭4情報の読み終わりも時間予算へ入れてから、通常写真の長さを調整する。
  let cursor = 0;
  for (const shot of plan.shots) {
    shot.at = frame(cursor);
    const entry = textShots.find(t => t.shot === shot);
    if (entry) { entry.offset = Math.max(.25, plan.opening.duration - shot.at + .25); shot.duration += entry.offset - .25; }
    cursor = frame(cursor + shot.duration);
  }
  // 固定の結び3秒を含め90秒以内。読む時間ではなく、言葉のない通常写真を詰める。
  let excess = plan.shots.reduce((sum, shot) => sum + shot.duration, 0) - CONTENT_SECONDS_LIMIT;
  for (const shot of plan.shots.slice(1)) {
    if (excess <= 0) break;
    if (shot.kind !== 'photo' || shot.at < plan.opening.duration || shot.peak || textShots.some(entry => entry.shot === shot)) continue;
    const reduction = Math.min(Math.ceil(excess * 2) / 2, Math.max(0, shot.duration - 1.5));
    shot.duration -= reduction; excess -= reduction;
  }
  for (const shot of plan.shots.slice(1)) {
    if (excess <= 0) break;
    if (shot.kind !== 'video' || shot.peak || shot.at < plan.opening.duration || textShots.some(entry => entry.shot === shot)) continue;
    const reduction = Math.min(Math.ceil(excess * 2) / 2, Math.max(0, shot.duration - 1.5));
    shot.duration -= reduction; shot.to = frame(shot.from + shot.duration); excess -= reduction;
    const cue = plan.audio.find(a => a.mediaId === shot.mediaId);
    if (cue) {
      // 字幕はまだ挿入前の時刻。文字ページを足した後のshot.atで消すと、別の声を残してしまう。
      const previousEnd = cue.at + cue.to - cue.from;
      plan.captions = plan.captions.filter(c => !(c.at >= cue.at && c.at < previousEnd) || c.at + c.duration <= cue.at + shot.duration);
      cue.to = shot.to;
      const duck = plan.music.ducks.find(d => d.at === cue.at); if (duck) duck.duration = shot.duration;
    }
  }
  const oldAudio = plan.audio.map(cue => ({ ...cue }));
  at = 0;
  for (const shot of plan.shots) {
    shot.at = frame(at);
    at = frame(at + shot.duration);
  }
  const deltaFor = cue => plan.shots.find(s => s.mediaId === cue.mediaId && s.kind === 'video').at - cue.at;
  plan.captions = plan.captions.map(caption => { const old = oldAudio.find(a => caption.at >= a.at && caption.at < a.at + a.to - a.from); return old ? { ...caption, at: frame(caption.at + deltaFor(old)) } : caption; });
  plan.music.ducks = plan.music.ducks.map(duck => { const old = oldAudio.find(a => a.at === duck.at); return old ? { ...duck, at: frame(duck.at + deltaFor(old)) } : duck; });
  for (const cue of plan.audio) {
    const shot = plan.shots.find(s => s.mediaId === cue.mediaId && s.kind === 'video');
    cue.at = shot.at;
  }
  plan.texts = textShots.map(({ shot, offset, ...entry }) => ({ ...entry, mediaId: shot.mediaId, at: frame(shot.at + offset), duration: frame(shot.duration - offset - .25) }));
  // 隣り合う言葉の間に字幕と背景が消える半秒を作らない。別の場面へ文を延ばすことはしない。
  for (const [index, text] of plan.texts.entries()) {
    const next = plan.texts[index + 1];
    if (next?.mediaId === text.mediaId && next.at - (text.at + text.duration) <= .51) text.duration = frame(next.at - text.at);
    else if (!next && at - (text.at + text.duration) <= .26) text.duration = frame(at - text.at);
  }
  const range = kind => {
    const cues = plan.texts.filter(t => t.kind === kind);
    return cues.length ? { at: cues[0].at, duration: frame(cues.at(-1).at + cues.at(-1).duration - cues[0].at), text: cues[0].fullText } : { at: 0, duration: 0, text: '' };
  };
  plan.quote = range('owner'); plan.ending = range('keep');
  if (insight) plan.insight = { ...range('insight'), label: chars(plain(insightLabel)) <= 20 ? plain(insightLabel) : '', text: insight, displayText: insightDisplay, confirmed: true };
  plan.duration = frame(at);
  // 一曲を頭から連続再生したまま、本人が選んだ場面だけ約1.5dB持ち上げる。原音の声はduckが優先。
  const musicPeak = originalShots.find(s => s.peak && s.kind !== 'freeze');
  if (musicPeak) plan.music.swell = { at: musicPeak.at, duration: musicPeak.duration, volume: .65 };
  plan.opening.duration = Math.min(4, plan.duration);
  plan.quiet.at = plan.duration;
  // 確かな映像への反応は絵だけに使う。本人がしたことを語る字幕・仮説には変換しない。
  const acted = new Set(), sceneBudget = sceneActivityBudget();
  plan.remori = plan.shots.flatMap((s, index) => {
    const words = textShots.find(t => t.shot === s);
    const speech = plan.captions.some(c => c.at < s.at + s.duration && c.at + c.duration > s.at);
    const activity = !speech && !s.presentation && s.kind !== 'freeze' && !acted.has(s.mediaId)
      ? activityForMedia(book, s.mediaId, s.kind === 'video' ? { from: s.from, to: s.to } : undefined, sceneBudget.excluded()) : null;
    if (activity) {
      acted.add(s.mediaId);
      sceneBudget.use(activity.activity);
      return [{ at: s.at, duration: Math.min(4, s.duration), mood: 'normal', action: 'guide', ...activity }];
    }
    // 未知の物を演じる代わりに、その素材を一緒に見る。原音の発話中は画と声へ集中させる。
    const action = words?.kind === 'keep' ? 'tie' : words?.kind === 'owner' ? 'listen' : words?.kind === 'insight' || index === 0 ? 'guide' : s.selectionIds.length ? 'listen' : index % 2 ? 'peek' : 'guide';
    if (!action || speech) return [];
    return [{ at: s.at, duration: Math.min(3, s.duration), mediaId: s.mediaId,
      mood: action === 'tie' ? 'cherish' : words?.kind === 'insight' ? 'offer' : 'normal', action }];
  });
  // 同じ写真の文章ページごとに入場を繰り返さない。受け止めから結びへの役割変化は残す。
  plan.remori = plan.remori.reduce((cues, cue) => {
    const previous = cues.at(-1);
    const scene = at => plan.shots.find(s => at >= s.at && at < s.at + s.duration)?.mediaId;
    if (previous?.action === cue.action && !previous.activity && !cue.activity && Math.abs(previous.at + previous.duration - cue.at) < .04 && scene(previous.at) === scene(cue.at)) previous.duration = frame(previous.duration + cue.duration);
    else cues.push({ ...cue });
    return cues;
  }, []);
  if (preference.music === 'none') delete plan.music;
  return plan;
}

// 合否はレンダー後の目視・実音測定と併せて判断する。ここでは編集表から証明できる値だけを返す。
export function inspectEditPlan(plan) {
  const overlaps = [], syncErrors = [];
  for (let i = 0; i < plan.audio.length; i++) {
    const a = plan.audio[i];
    for (let j = i + 1; j < plan.audio.length; j++) {
      const b = plan.audio[j];
      if (a.mediaId === b.mediaId && Math.min(a.to, b.to) - Math.max(a.from, b.from) > 1 / 60) overlaps.push({ mediaId: a.mediaId, first: i, second: j });
    }
    const s = plan.shots.find(s => s.kind === 'video' && s.mediaId === a.mediaId && a.at < s.at + s.duration && s.at < a.at + a.to - a.from);
    if (!s || Math.abs((s.from - a.from) - (s.at - a.at)) > 1 / 60) syncErrors.push(i);
  }
  const cuts = plan.shots.map(s => s.at).filter(t => t > 0);
  const paper = plan.shots.filter(s => s.kind === 'paper').reduce((sum, s) => sum + s.duration, 0);
  const freeze = plan.shots.filter(s => s.kind === 'freeze').map(s => s.duration);
  const runs = mediaRuns(plan.shots), visited = new Set(), revisitedMedia = [];
  for (const run of runs) { if (visited.has(run.mediaId)) revisitedMedia.push({ mediaId: run.mediaId, at: run.at }); visited.add(run.mediaId); }
  return { durationSeconds: plan.duration, cutIntervalsSeconds: plan.shots.map(s => s.duration),
    mediaRunIntervalsSeconds: runs.map(r => r.duration), maxContinuousMediaSeconds: Math.max(0, ...runs.map(r => r.duration)), revisitedMedia,
    maxShotSeconds: Math.max(0, ...plan.shots.map(s => s.duration)),
    maxSourceFreezeSeconds: Math.max(0, ...freeze),
    // 写真はカメラが動く。実際に止まる画素の時間はコマ差分で別途測る。
    textOnlySeconds: paper + (plan.version === 1 ? plan.quote.duration + (plan.insight?.duration ?? 0) + plan.ending.duration : 0),
    beatSeconds: .5, cutBeatOffsetsSeconds: cuts.map(t => frame(Math.abs(t - beat(t)))),
    repeatedSourceIntervals: overlaps, syncErrors, originalAudioSeconds: frame(plan.audio.reduce((n, a) => n + a.to - a.from, 0)),
    musicGain: plan.music ?? null };
}

export function validEditPlan(v) {
  if (!object(v) || ![1, 2].includes(v.version) || v.fps !== 30 || !finite(v.duration) || v.duration < (v.version === 1 ? 30 : 1 / 30) || v.duration > 90 || !object(v.opening)) return false;
  const timing = o => object(o) && finite(o.at) && finite(o.duration) && o.at >= 0 && o.duration >= 0 && o.at + o.duration <= v.duration + .04;
  if (v.presentationVersion !== undefined && ![3, 4, 5, 6].includes(v.presentationVersion)) return false;
  if (v.presentationVersion >= 4 && v.duration > CONTENT_SECONDS_LIMIT) return false;
  if (Array.isArray(v.shots) && v.shots.some(s => !object(s) || (s.presentation !== undefined && s.presentation !== 'album') || (s.allowArtOverlap !== undefined && typeof s.allowArtOverlap !== 'boolean'))) return false;
  if (!finite(v.opening.duration) || v.opening.duration <= 0 || v.opening.duration > 6 || !['title', 'who', 'where', 'when'].every(k => typeof v.opening[k] === 'string' && v.opening[k].length <= 120)) return false;
  if (v.insight !== undefined && !(timing(v.insight) && typeof v.insight.label === 'string' && v.insight.label.length <= 20)) return false;
  if (!Array.isArray(v.shots) || v.shots.length > 36 || !v.shots.length || !v.shots.every(s => timing(s) && ['photo', 'video', 'freeze', 'paper'].includes(s.kind) && motions.includes(s.motion) && typeof s.mediaId === 'string' && typeof s.caption === 'string' && s.caption.length <= 80 && finite(s.from) && finite(s.to) && s.from >= 0 && s.to <= 30 && object(s.focus) && [s.focus.x, s.focus.y].every(n => finite(n) && n >= 0 && n <= 1) && (s.kind !== 'freeze' || finite(s.freezeAt)))) return false;
  if (!Array.isArray(v.audio) || v.audio.length > 24 || !v.audio.every(a => typeof a.mediaId === 'string' && finite(a.at) && a.at >= 0 && finite(a.from) && a.from >= 0 && finite(a.to) && a.to > a.from && a.to <= 30 && a.at + a.to - a.from <= v.duration + .04 && finite(a.volume) && a.volume >= 0 && a.volume <= 1)) return false;
  if (!Array.isArray(v.captions) || v.captions.length > 100 || !v.captions.every(c => timing(c) && typeof c.text === 'string' && c.text.length <= 80)) return false;
  if (!(timing(v.quiet) && timing(v.quote) && timing(v.ending) && [v.quote, v.ending].every(w => typeof w.text === 'string' && w.text.length <= 120)
    && Array.isArray(v.remori) && v.remori.length <= 36 && v.remori.every(timing))) return false;
  // 旧版のcueはそのまま受け付ける。追加の場面演出は、根拠IDと同じ素材の時間内に限る。
  if (v.remori.some(c => c.activity !== undefined && (!activities.includes(c.activity)
    || typeof c.evidenceId !== 'string' || !c.evidenceId || c.evidenceId.length > 200
    || typeof c.mediaId !== 'string' || !v.shots.some(s => s.mediaId === c.mediaId
      && c.at >= s.at && c.at + c.duration <= s.at + s.duration + .04)))) return false;
  if (v.presentationVersion >= 6 && limitSceneActivities(v.remori).some((cue, index) => cue.activity !== v.remori[index].activity)) return false;
  if (v.version === 1) return v.duration <= 60;
  if (v.preferences !== undefined && (!object(v.preferences) || !['natural', 'brisk', 'gentle'].includes(v.preferences.pace) || !['auto', 'short', 'full'].includes(v.preferences.length))) return false;
  if (v.preferences?.music !== undefined && !['warm', 'bright', 'calm', 'none'].includes(v.preferences.music)) return false;
  const silent = v.preferences?.music === 'none';
  if (silent ? v.music !== undefined : !object(v.music) || v.music.bpm !== 120 || v.music.underOriginal !== .045) return false;
  const threadMix = v.music?.mixVersion === 2;
  if (!silent && (threadMix ? v.music.file !== musicTrack(v.preferences?.music) || v.music.volume !== .55 || v.music.attack !== .6 || v.music.release !== .9
    || (v.music.swell !== undefined && !(timing(v.music.swell) && v.music.swell.volume === .65))
    : v.music.mixVersion !== undefined || v.music.file !== 'sounds/memory-walk.wav' || ![.12, .55].includes(v.music.volume))) return false;
  if (v.texts !== undefined && (!Array.isArray(v.texts) || v.texts.length > 20 || !v.texts.every(t => timing(t) && ['owner', 'keep', 'insight'].includes(t.kind) && typeof t.text === 'string' && chars(t.text) <= 120 && typeof t.fullText === 'string' && chars(t.fullText) <= 120 && Number.isInteger(t.part) && Number.isInteger(t.parts) && t.part >= 0 && t.part < t.parts))) return false;
  for (const kind of ['owner', 'keep', 'insight']) {
    const pages = (v.texts ?? []).filter(t => t.kind === kind);
    if (pages.length && (pages.map(p => p.text).join('') !== pages[0].fullText || pages.some((p, i) => p.part !== i || p.parts !== pages.length || p.fullText !== pages[0].fullText || p.duration < chars(p.text) / 8))) return false;
    if (kind === 'insight' && pages.length && (v.insight?.confirmed !== true || (v.insight.displayText ?? v.insight.text) !== pages[0].fullText
      || (v.insight.displayText !== undefined && v.insight.displayText !== v.insight.label && v.insight.displayText !== v.insight.text))) return false;
  }
  if (!silent && (!Array.isArray(v.music.ducks) || !v.music.ducks.every(d => timing(d) && finite(d.volume) && d.volume >= 0
    && (threadMix ? d.kind === 'environment' ? d.volume === .20 : d.kind === 'voice-or-unknown' && d.volume <= .045 : d.volume <= .045)))) return false;
  const report = inspectEditPlan(v);
  return !report.repeatedSourceIntervals.length && !report.syncErrors.length && v.shots.every((s, i) => s.kind !== 'paper' && s.duration > 0
    && Math.abs(s.at - (i ? v.shots[i - 1].at + v.shots[i - 1].duration : 0)) < .04)
    && Math.abs(v.shots.at(-1).at + v.shots.at(-1).duration - v.duration) < .04;
}
