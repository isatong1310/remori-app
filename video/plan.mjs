// DB・署名URLの発行と分けて、実際の入力変換を鍵なしで確認できるようにする。
import { selectCoveredScenes, sceneDateLabel } from "./scene-selection.mjs";
import { artMayOverlap, buildEditPlan, validEditPlan } from "./edit-plan.mjs";
import { activities, activityForMedia, limitSceneActivities } from "./activity.mjs";
const MAX_SCENES = 12;
// video/src/theme.ts の TIMING.videoMax・peakVideoMax と同じ（動画の場面の長さの上限）
const VIDEO_MAX = 4.5;
const PEAK_VIDEO_MAX = 6;
const PLAYABLE_PHOTO = /\.(jpe?g|png|webp|gif)$/i;

const dot = (d) => d.replaceAll("-", ".");
function dateText(start, end) {
  if (!start) return "";
  if (!end || end === start) return dot(start);
  return start.slice(0, 4) === end.slice(0, 4) ? `${dot(start)} – ${dot(end.slice(5))}` : `${dot(start)} – ${dot(end)}`;
}

export async function buildVideoProps({ plan, memory, media, book = null }, signed, { photosOnly = false } = {}) {
  if (plan.word_review?.state === "pending") throw new Error("本人の言葉の確認を待っています");
  const urls = new Map();
  const sign = path => { if (!urls.has(path)) urls.set(path, signed(path)); return urls.get(path); };
  const byId = new Map(media.map((m) => [m.id, m]));
  const input = [...(plan.scenes ?? [])];
  if (plan.peak_media_id && !input.some((s) => s.media_id === plan.peak_media_id)) {
    input.push({ media_id: plan.peak_media_id, caption: "" });
  }
  const seen = new Set();
  const usable = input.filter((s) => {
    const m = byId.get(s.media_id);
    if (!m || seen.has(m.id)) return false;
    if (m.kind === "photo" && !PLAYABLE_PHOTO.test(m.storage_path)) return false;
    if (m.kind === "video" && photosOnly) return false;
    seen.add(m.id);
    return true;
  });
  const isPeak = (s) => !!plan.peak_media_id && s.media_id === plan.peak_media_id;
  // 話した内容を言葉以外で見せる材料（アプリ側で確かめずみ・visuals.ts）。古い構成には無い。
  const talked = new Set(plan.talked_media_ids ?? []);
  const motifOf = new Map((plan.motifs ?? []).map((m) => [m.media_id, m.motif]));
  // 覚えている色（10/18）：本人がその写真について言った色（アプリ側で、その写真への本人の返事に色の言葉があるか確かめずみ）。古い構成には無い
  const colorOf = new Map((plan.color_scenes ?? []).map((c) => [c.media_id, c]));
  // 素材と演出の部品（10/18。アプリ側で本人の言葉と確かめずみ・visuals.ts の touches）。古い構成には無い
  const touchOf = new Map((plan.touches ?? []).map((t) => [t.media_id, t]));
  const peak = usable.find(isPeak);
  const covered = selectCoveredScenes(usable, MAX_SCENES, isPeak);
  const kept = peak ? [...covered.filter((s) => s !== peak), peak] : covered;
  // 動画の場面は、その動画の長さより長く見せられない。本人の言葉の一言が読みきれない長さなら、一言を出さない（1秒8文字。一言は0.5秒後に出て、最後の0.5秒は次へ移る・10/18 Codexの見直し）
  const readable = (s) => {
    const m = byId.get(s.media_id);
    if (m.kind !== "video" || !s.said) return s;
    const seconds = Math.max(2, Math.min(m.duration_sec ?? VIDEO_MAX, isPeak(s) ? PEAK_VIDEO_MAX : VIDEO_MAX));
    const chars = Math.floor((seconds - (isPeak(s) ? 0.9 : 0.5) - 0.5) * 8);
    return [...(s.caption ?? "")].length <= chars ? s : { ...s, caption: "", said: false };
  };
  for (let i = 0; i < kept.length; i++) kept[i] = readable(kept[i]);
  // 語りの背骨の役を、最後に使う場面で直す（アプリの turn.ts の settleBeats と同じ決まり）。写真だけの再試行で先頭が変わっても、
  // 最初の場面に「でも、」が付かない。「行く前は、」「でも、」は本人の言葉そのままの一言があるときだけ
  let turned = false;
  const beatOf = (s, i) => {
    if (isPeak(s) || !s.said) return "moment";
    if (s.beat === "before" && i === 0) return "before";
    if (s.beat === "turn" && i > 0 && !turned) { turned = true; return "turn"; }
    return "moment";
  };
  const beats = kept.map(beatOf);
  const scenes = await Promise.all(kept.map(async (s, i) => {
    const m = byId.get(s.media_id);
    return {
      kind: m.kind,
      src: await sign(m.storage_path),
      caption: [...(s.caption ?? "")].slice(0, 40).join(""),
      dateLabel: sceneDateLabel(m.taken_at, memory),
      durationSec: m.duration_sec ?? null,
      peak: isPeak(s),
      talked: talked.has(s.media_id),
      motif: motifOf.get(s.media_id) ?? null,
      // 語りの背骨（第3版）。古い構成には無いので、今までどおりの見出しと一言になる
      beat: beats[i],
      said: !!s.said,
      color: m.kind === "photo" ? colorOf.get(s.media_id)?.color ?? null : null,
      colorWord: m.kind === "photo" ? colorOf.get(s.media_id)?.word ?? null : null,
      pace: m.kind === "photo" ? touchOf.get(s.media_id)?.pace ?? null : null,
      light: touchOf.get(s.media_id)?.light ?? null,
      word: touchOf.get(s.media_id)?.word ?? null,
      wordStyle: touchOf.get(s.media_id)?.word_style ?? null,
      remoriLine: isPeak(s) ? null : touchOf.get(s.media_id)?.remori_line ?? null,
      remoriMood: touchOf.get(s.media_id)?.remori_mood ?? null,
    };
  }));
  if (!scenes.length) throw new Error("動画に使える写真・動画がない");
  let edit;
  if (plan.materials_version === 1) {
    // 確認待ちでは上で止める。確定済みの構成だけ署名URLに置き換える。
    const saved = !photosOnly && validEditPlan(plan.edit);
    // 素材帳がある旧v2は今回の絵の反応と終盤構成へ。v1・根拠のない旧記録はそのまま読める。
    const upgradePresentation = saved && book && plan.edit.version === 2 && plan.edit.presentationVersion !== 6;
    const source = saved && !upgradePresentation ? plan.edit : buildEditPlan({ book,
      media: media.filter(m => !photosOnly || m.kind === 'photo'), raw: plan.editing, quote: plan.quote, keepQuote: plan.keep_quote, peakMediaId: plan.peak_media_id, insightConfirmed: plan.insight_confirmed === true, insightLabel: plan.insight_label, insightSentence: plan.insight_sentence, preferences: plan.word_review?.preferences ?? plan.edit?.preferences });
    const url = async id => { const m = byId.get(id); return m ? sign(m.storage_path) : undefined; };
    // 保存後に変わった読み取りや言い直しを再演しない。絵の根拠だけを再照合し、文章は変えない。
    // 別の新しい発言を根拠に、保存済みの場面へ動作を後付けしない。
    const remori = limitSceneActivities(source.remori.map(cue => {
      if (cue.activity === undefined) return cue;
      const shot = source.shots.find(s => s.mediaId === cue.mediaId && cue.at < s.at + s.duration && cue.at + cue.duration > s.at);
      const interval = shot?.kind === 'video' ? { from: shot.from, to: shot.to }
        : shot?.kind === 'freeze' && Number.isFinite(shot.freezeAt) ? { from: shot.freezeAt, to: shot.freezeAt + 1 / 30 } : undefined;
      const evidence = book && byId.has(cue.mediaId) ? activityForMedia(book, cue.mediaId, interval, activities.filter(activity => activity !== cue.activity)) : null;
      if (evidence?.activity === cue.activity && evidence.evidenceId === cue.evidenceId && evidence.mediaId === cue.mediaId) return cue;
      const withoutActivity = { ...cue };
      delete withoutActivity.activity; delete withoutActivity.evidenceId;
      return withoutActivity;
    }));
    edit = { ...source, remori, opening: { ...source.opening, ...(source.opening.mediaId && byId.has(source.opening.mediaId) ? { src: await url(source.opening.mediaId) } : { kind: 'paper', mediaId: null }) },
      shots: await Promise.all(source.shots.filter(s => s.kind === 'paper' || byId.has(s.mediaId)).map(async s => ({ ...s, ...(source.version === 2 ? { allowArtOverlap: s.kind === 'photo' && byId.get(s.mediaId)?.kind === 'photo' && artMayOverlap(book, s.mediaId) } : {}), ...(s.kind !== 'paper' ? { src: await url(s.mediaId), dateLabel: sceneDateLabel(byId.get(s.mediaId)?.taken_at, memory) ?? '' } : {}) }))),
      audio: await Promise.all(source.audio.filter(a => byId.get(a.mediaId)?.kind === 'video').map(async a => ({ ...a, src: await url(a.mediaId) }))) };
  }
  return {
    ...(edit ? { edit } : {}),
    title: plan.title || memory.title || (memory.place_name ? `${memory.place_name}の思い出` : "思い出"),
    dateText: dateText(memory.start_date, memory.end_date),
    place: memory.place_name ?? "",
    cover: scenes.find((s) => s.kind === "photo")?.src ?? null,
    closingCover: scenes.find((s) => s.peak && s.kind === "photo")?.src ?? null,
    scenes,
    quote: plan.quote ?? "",
    insightLabel: plan.insight_label ?? "",
    insightSentence: plan.insight_sentence ?? "",
    // おわりの本人の一文（アプリ側で本人の発言と照合ずみ。古い構成には無いので、決まった言葉に戻る）
    keepQuote: plan.keep_quote ?? "",
    keepDate: plan.keep_quote && plan.talked_on ? dot(plan.talked_on) : "",
    tripColor: plan.trip_color ?? null,
  };
}
