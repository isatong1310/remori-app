import { z } from "zod";
import { BINDING, FPS, TIMING } from "./theme";
import { selectCoveredScenes } from "../scene-selection.mjs";
import { validEditPlan, type EditPlan } from "../edit-plan.mjs";
import { BRAND_ENDING_SECONDS } from "../film-timing.mjs";

// 思い出動画の入力。アプリの構成（recipes.plan）から、書き出し係（worker.mjs）が組み立てる。
// Composition の名前 Dish と、保存先の dishes バケットは、アプリとの互換のため旧名のまま。
export const DishSchema = z.object({
  title: z.string(),
  dateText: z.string(),
  place: z.string(),
  cover: z.string().nullable(), // はじまり・本人の言葉などの背景に使う写真
  scenes: z.array(
    z.object({
      kind: z.enum(["photo", "video"]),
      src: z.string(),
      caption: z.string(),
      dateLabel: z.string().optional(),
      durationSec: z.number().nullable(),
      peak: z.boolean().optional(), // 会話でいちばん気持ちが動いた場面（写真の最後に長く出る）
      talked: z.boolean().optional(), // 会話で本人が話した写真（REMORIが見せて答えた・本人が選んだ）
      motif: z.string().nullable().optional(), // 本人がこの写真について話したもの（river・car・music など。src/lib/server/cooking/visuals.ts の MOTIFS）
      // 語りの背骨（第3版 10/18・docs/inner-design.md）：before＝行く前、turn＝想像とちがったこと、moment＝そのほか。古い構成には無い
      beat: z.enum(["before", "moment", "turn"]).optional(),
      said: z.boolean().optional(), // 一言が本人の言ったことそのまま（アプリで照合ずみ）。「」をつけて出す
      // 覚えている色（10/18）：本人がこの写真について言った色（mizuiro など）と、本人の言った色の言葉（「水色」）。写真のその色だけを残す
      color: z.string().nullable().optional(),
      colorWord: z.string().nullable().optional(),
      // 素材と演出の部品（10/18・src/lib/server/cooking/visuals.ts の touches。アプリで本人の言葉と確かめずみ）。古い構成には無い
      pace: z.enum(["slow", "quick"]).nullable().optional(), // 時間の流れ：ゆっくり長く／はっと寄って短く
      light: z.enum(["warm", "cool", "sparkle"]).nullable().optional(),
      word: z.string().nullable().optional(), // 目立たせる本人の言葉
      wordStyle: z.enum(["big", "beat", "soft", "echo"]).nullable().optional(),
      remoriLine: z.string().nullable().optional(), // REMORIのひとこと（吹き出し）
      remoriMood: z.enum(["happy", "nod", "think", "remember", "cherish"]).nullable().optional(),
    }),
  ),
  closingCover: z.string().nullable().optional(), // 本人の言葉・この旅のあなた・おわりの背景（山場の写真）
  quote: z.string(),
  insightLabel: z.string(),
  insightSentence: z.string(),
  // 本人の「残したい理由」の一文で、おわりの結びを置きかえる（依頼1015_02。空なら決まった言葉）
  keepQuote: z.string().optional(),
  keepDate: z.string().optional(), // 振り返った日（2026.10.15）。おわりの一文に添える
  tripColor: z.string().nullable().optional(), // 本人が会話で言った色（mizuiro・yuyake など。visuals.ts の TRIP_COLORS）。言っていなければ null
  // 読み取りのある思い出だけ、新しい編集を使う。検査も書き出し係と共通にする。
  edit: z.custom<EditPlan>(validEditPlan).optional(),
});

export type DishProps = z.infer<typeof DishSchema>;
export type Scene = DishProps["scenes"][number];

// workerを通らないプレビューでも、山場を最後に残した同じ並びで時間を計算する。
export function selectedScenes(scenes: Scene[]): Scene[] {
  const peak = scenes.find((s) => s.peak);
  const covered = selectCoveredScenes(scenes, TIMING.maxScenes, (scene) => scene === peak);
  const selected = peak ? [...covered.filter((s) => s !== peak), peak] : covered;
  // 最後に残った並びで確かめる。写真だけの再試行でも、山場の直前には演出を重ねない。
  return selected.map((scene, index) => {
    if (peak && index === selected.length - 2) return { ...scene, pace: null, light: null, color: null, colorWord: null, word: null, wordStyle: null, remoriLine: null, remoriMood: null };
    // 山場は長く、ゆっくり見せる。quick の指定で短くしたり、急に寄ったりしない。
    return scene.peak && scene.pace === "quick" ? { ...scene, pace: null } : scene;
  });
}

export function bindingScenes(scenes: Scene[]): Scene[] {
  const selected = selectedScenes(scenes);
  const talked = selected.filter((scene) => scene.talked);
  // 古い構成に山場も無ければ、実際に見せた最初の1枚を本へ入れる。
  const peak = selected.find((scene) => scene.peak);
  return talked.length ? talked.slice(0, 3) : peak ? [peak] : selected.slice(0, 1);
}

// 山場が動画なら、見せた最後のフレームを言葉の場面にも残す。長さ不明なら先頭を使う。
export function closingVideoFrame(scene: Scene): number {
  if (!scene.durationSec || !Number.isFinite(scene.durationSec) || scene.durationSec <= 0) return 0;
  return Math.max(0, Math.floor(Math.min(sceneSeconds(scene), scene.durationSec) * FPS) - 1);
}

// 本人の言葉は1文字ずつ出す。出しきるまでの秒数（短い言葉は速く、長い言葉もだらだらしない）
export const typingSeconds = (text: string) => Math.min(3.5, Math.max(1.5, text.length * 0.07));
// 本人の言葉の場面：出しきってから、読む時間を最低4秒（長い言葉は1秒8文字）とる（Codexの見直し 1013_02）
export const quoteSeconds = (quote: string) => Math.min(14, Math.max(TIMING.quote, 0.9 + typingSeconds(quote) + Math.max(4, quote.length / 8) + TIMING.transition));
// この旅のあなた：理由の文が出てから、読む時間をとる
export const insightSeconds = (sentence: string) => Math.min(14, Math.max(TIMING.insight, 1.6 + Math.max(4.5, sentence.length / 8) + 1));
// おわり：本人の「残したい理由」が出きってから（KEEP_SHOWN秒）、読む時間を最低4秒（1秒8文字）。最後の場面なので、読み終えたあと少し残す
export const KEEP_AT = BINDING.keepAt;
const KEEP_SHOWN = KEEP_AT + 0.4;
export const endingSeconds = (keepQuote?: string) =>
  // 長文だけ9秒超を許し、読む時間を守る（社長確認済み・1015_03）。
  keepQuote?.trim() ? Math.max(TIMING.ending, KEEP_SHOWN + Math.max(4, Array.from(keepQuote).length / 8) + 0.8) : TIMING.ending;

// 山場は長く見せる（ピーク・エンド：いちばん心が動いた瞬間を、本人の言葉の直前に置いて長めに）
export function sceneSeconds(scene: Scene): number {
  if (scene.kind === "video") {
    const max = scene.peak ? TIMING.peakVideoMax : TIMING.videoMax;
    return Math.max(2, Math.min(scene.durationSec ?? max, max));
  }
  // 本人の言葉の一言が長いときは、読みきれるように少し長く見せる（1秒8文字。12字をこえた分だけ、最大1.5秒・10/18 Codexの見直し）
  const base = scene.peak ? TIMING.peak : TIMING.photo;
  const extra = scene.said ? Math.min(1.5, Math.max(0, Array.from(scene.caption).length - 12) / 8) : 0;
  // 時間の流れ（pace）：slow は1.35倍、quick は0.8倍（2.4秒より短くしない）。REMORIのひとことがあれば、読む間を少し足す
  const paced = scene.pace === "slow" ? base * 1.35 : scene.pace === "quick" ? Math.max(2.4, base * 0.8) : base;
  return paced + extra + (scene.color ? TIMING.colorExtra : 0) + (scene.remoriLine ? 0.8 : 0);
}

// 各場面の長さ（フレーム）。並び：はじまり → 写真・動画 → 本人の言葉 → この旅のあなた → おわり
export function segmentFrames(props: DishProps): number[] {
  return [
    TIMING.opening,
    ...selectedScenes(props.scenes).map(sceneSeconds),
    ...(props.quote.trim() ? [quoteSeconds(props.quote)] : []),
    insightSeconds(props.insightSentence),
    endingSeconds(props.keepQuote),
  ].map((s) => Math.round(s * FPS));
}

export const TRANSITION_FRAMES = Math.round(TIMING.transition * FPS);

export function contentFrames(props: DishProps): number {
  if (props.edit) return Math.round(props.edit.duration * FPS);
  const segments = segmentFrames(props);
  return segments.reduce((a, b) => a + b, 0) - TRANSITION_FRAMES * (segments.length - 1);
}

// 本文の原音・言葉を切らずに、最後へ必ずコピーとロゴを添える。
export function totalFrames(props: DishProps): number {
  return contentFrames(props) + Math.round(BRAND_ENDING_SECONDS * FPS);
}
