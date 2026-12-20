// 読み取り係・サーバー・動画が共有する形。読めなかった内容を推測で補わない。
export const READING_LIMITS = Object.freeze({
  maxMedia: 20, maxVideos: 3, sampleEverySec: 0.5, maxClipSec: 30,
  maxFramesPerClip: 40, maxFrames: 120, maxBytes: 150 * 1024 * 1024,
  maxResponseBytes: 2 * 1024 * 1024, maxMs: 90_000, workerMs: 85_000,
  maxUsd: 0.15, maxOutputTokens: 15000,
  // 公開前にClaudeが料金を再確認する。既存usage.tsと同じHaikuの単価で予約額を計算。
  inputUsdPerMillion: 0.1, outputUsdPerMillion: 0.5, transcribeUsdPerSec: 0.0004,
});
export const finite = (value, fallback = 0) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
export const clamp = (value, low, high) => Math.min(high, Math.max(low, finite(value, low)));
const object = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const list = value => Array.isArray(value) ? value : [];
const text = (value, max = 300) => typeof value === 'string' && value.length <= max ? value.trim() : '';
// 人の関係は、写真だけでは分からない。読み取り係は登録内容を受け取らない。
const inferredRelation = /兄弟|姉妹|親子|恋人|夫婦|カップル|父親|母親|お父さん|お母さん|彼氏|彼女|家族|友達|友人/u;
const factual = value => { const result = text(value); return inferredRelation.test(result) ? '' : result; };
// 動画の上に出す短い名前。長い文は字幕にしない。
const shortLabel = value => { const result = factual(value); return [...result].length <= 16 ? result : ''; };
const point = value => {
  const p = object(value);
  return Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) } : null;
};
const interval = (value, duration) => {
  const v = object(value);
  if (!Number.isFinite(v.from) || !Number.isFinite(v.to)) return null;
  const from = clamp(v.from, 0, duration), to = clamp(v.to, 0, duration);
  return to > from ? { from, to } : null;
};
export function readingLimits(overrides = {}) {
  const result = { ...READING_LIMITS };
  // 呼ぶ側が上限を広げることはできない。単価は固定し、値下げによる予算のすり抜けも防ぐ。
  for (const key of ['maxMedia', 'maxVideos', 'maxClipSec', 'maxFramesPerClip', 'maxFrames', 'maxBytes', 'maxResponseBytes', 'maxMs', 'workerMs', 'maxUsd', 'maxOutputTokens']) {
    if (Number.isFinite(overrides[key]) && overrides[key] > 0) result[key] = Math.min(result[key], overrides[key]);
  }
  result.workerMs = Math.min(result.workerMs, result.maxMs);
  return result;
}
export function readingMedia(media, limits = READING_LIMITS) {
  const seen = new Set(); let videos = 0;
  return list(media).filter(m => {
    if (!m || !/^[a-zA-Z0-9_-]{1,100}$/u.test(m.id ?? '') || seen.has(m.id) || !['photo', 'video'].includes(m.kind)) return false;
    seen.add(m.id);
    if (m.kind === 'video' && ++videos > limits.maxVideos) return false;
    return true;
  }).slice(0, limits.maxMedia).map(m => ({ id: m.id, kind: m.kind, url: text(m.url, 8000), durationSec: Number.isFinite(m.durationSec) && m.durationSec > 0 ? m.durationSec : null }));
}
export function unavailableReading(media, metrics = {}) {
  return { version: 1, status: 'unavailable', clips: {}, photos: {}, unread: readingMedia(media).map(m => m.id), metrics: { elapsedMs: 0, frames: 0, transcribedSeconds: 0, estimatedUsd: 0, ...metrics } };
}
export function sanitizeReading(raw, media, limits = READING_LIMITS) {
  const source = object(raw), clips = {}, photos = {}, unread = [];
  for (const m of readingMedia(media, limits)) {
    if (m.kind === 'video') {
      const c = object(object(source.clips)[m.id]);
      if (!Object.keys(c).length) { unread.push(m.id); continue; }
      const duration = Math.min(m.durationSec ?? limits.maxClipSec, clamp(c.durationSec, 0, limits.maxClipSec));
      if (duration <= 0) { unread.push(m.id); continue; }
      const summary = factual(c.summary), notice = factual(c.notice), label = shortLabel(c.label);
      const moments = list(c.moments).slice(0, 40).flatMap(item => {
        const timing = interval(item, duration), what = factual(item?.what);
        return timing && what ? [{ ...timing, what, energy: Math.round(clamp(item.energy, 1, 5)), sure: item.sure === true }] : [];
      });
      const speech = list(c.speech).slice(0, 80).flatMap(item => {
        const timing = interval(item, duration), words = text(item?.text, 160);
        return timing && words ? [{ ...timing, text: words, sure: item.sure === true }] : [];
      });
      // 全尺を山場として返した実応答があった。指定の1〜5秒を満たさない推定は採用しない。
      const best = interval(c.best, duration);
      clips[m.id] = {
        durationSec: duration, summary, label, sure: c.sure === true && !!summary,
        notice, moments, best: best && best.to - best.from >= 1 && best.to - best.from <= 5 ? best : null, face: point(c.face),
        sharp_at: Number.isFinite(c.sharp_at) ? clamp(c.sharp_at, 0, Math.max(0, duration - 1 / 30)) : null,
        speech, hasAudio: c.hasAudio === true,
        // 音量の0.5秒窓は画像の枚数と別。間引いた画像数で末尾の原音を切り捨てない。
        volume: list(c.volume).slice(0, Math.ceil(limits.maxClipSec * 2)).flatMap(v => Number.isFinite(v?.at) && v.at >= 0 && v.at < duration && Number.isFinite(v.db) ? [{ at: v.at, db: clamp(v.db, -100, 0) }] : []),
      };
    } else {
      const p = object(object(source.photos)[m.id]);
      if (!Object.keys(p).length) { unread.push(m.id); continue; }
      const label = shortLabel(p.label), what = factual(p.what), subject = point(p.subject), detail = point(p.detail), detailWhat = factual(p.detail?.what);
      photos[m.id] = {
        what, label, sure: p.sure === true && !!what,
        subject: subject && Number.isFinite(p.subject.w) && Number.isFinite(p.subject.h) ? { ...subject, w: clamp(p.subject.w, 0.01, 1), h: clamp(p.subject.h, 0.01, 1) } : null,
        detail: detail && detailWhat ? { ...detail, what: detailWhat } : null,
        energy: Math.round(clamp(p.energy, 1, 5)),
        // 人数が未知ならゼロにしない。本人の言葉を顔に重ねない判断で使う。
        people: Number.isInteger(p.people) && p.people >= 0 && p.people <= 100 ? p.people : null,
        colors: list(p.colors).filter(c => typeof c === 'string' && /^#[0-9a-f]{6}$/iu.test(c)).slice(0, 5),
      };
    }
  }
  const metrics = object(source.metrics);
  return {
    version: 1, status: !Object.keys(clips).length && !Object.keys(photos).length ? 'unavailable' : unread.length ? 'partial' : 'ready',
    clips, photos, unread,
    metrics: {
      elapsedMs: Math.max(0, finite(metrics.elapsedMs)), frames: Math.round(clamp(metrics.frames, 0, limits.maxFrames)),
      transcribedSeconds: clamp(metrics.transcribedSeconds, 0, limits.maxVideos * limits.maxClipSec),
      estimatedUsd: Math.max(0, finite(metrics.estimatedUsd)),
      ...(typeof metrics.model === 'string' ? { model: text(metrics.model, 100), inputTokens: Math.max(0, finite(metrics.inputTokens)), outputTokens: Math.max(0, finite(metrics.outputTokens)) } : {}),
    },
  };
}
