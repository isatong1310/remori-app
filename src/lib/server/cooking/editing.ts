import { buildEditPlan, editContext } from "../../../../video/edit-plan.mjs";
import type { VideoPreferences } from "../../../../video/edit-plan.mjs";
import type { MaterialBook } from "./material-book";
import { hasInsightEvidence } from "./material-honesty";

export { editContext };
// 根拠がないまま10回になったら、仮説を創作せず、登録と選んだ素材だけで結ぶ。
// 新しい素材帳がある会話だけに適用し、旧版の提案条件は変えない。
export function finishWithoutEvidence(book: MaterialBook | null, turns: number, media: { id: string }[]) {
  if (!book || turns < 10 || hasInsightEvidence(book) || !media.length) return null;
  return { title: book.items.find(item => item.kind === "title" && item.source === "registration")?.text.slice(0, 40) || "思い出",
    scenes: media.slice(0, 12).map((_, index) => ({ media: index + 1, caption: "" })), quote: "", keep_quote: "",
    insight_label: "", insight_sentence: "", closing: "写真と動画で、この思い出を結んでおくね。", editing: null };
}
// 元の編集指定はAIのデータ。確かめた言葉を保存したあとにも同じ素材帳で組み直す。
export function finishEdit(book: MaterialBook, media: { id: string; kind: string; duration_sec?: number | null }[], input: {
  editing?: unknown; quote: string; keep_quote?: string; peak_media_id?: string | null; touches?: unknown; insight_label?: string; insight_sentence?: string; insight_confirmed?: boolean; preferences?: VideoPreferences;
}) {
  return buildEditPlan({ book, media, raw: input.editing, quote: input.quote, keepQuote: input.keep_quote, peakMediaId: input.peak_media_id, insightConfirmed: input.insight_confirmed === true, insightLabel: input.insight_label, insightSentence: input.insight_sentence, preferences: input.preferences });
}
