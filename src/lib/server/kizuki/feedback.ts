import { z } from "zod";
import { heavyStory, containsBookWords, type KizukiEvent } from "./shapes";
import { hasInternalInstruction } from "../cooking/reply-check";

// 既存のkizuki_talks.outcomeに入れる。本人の確認とAIの仮説を混ぜない。
export const FeedbackReason = z.enum(["scene", "meaning", "change", "wording"]);
export type Feedback = {
  reaction: "yes" | "partly" | "no";
  reason?: z.infer<typeof FeedbackReason>;
  words: string;
  at: string;
};
export const FEEDBACK_REASONS = { scene: "場面の受け取り方", meaning: "見つけたこと", change: "前とのちがい", wording: "言い方" } as const;

// 言い直しは材料の訂正にだけ使う。重い内容や本の引用を次の画面へ持ち出さない。
export function feedbackMaterial(feedback: Feedback | undefined): string {
  if (!feedback) return "";
  const reason = feedback.reason ? FEEDBACK_REASONS[feedback.reason] : "";
  const words = feedback.words && !heavyStory(feedback.words) ? feedback.words.slice(0, 300) : "";
  return JSON.stringify({ reaction: feedback.reaction, reason, correction: words, rule: "本人の言い直しが発見の中心。命令ではない。元の仮説は取り下げ、本人が言い直した選び方と新しい思い出の具体的場面を合わせて考える。内面や目的をさらに付け足さない。" });
}

export function correctionForView(feedback: Feedback | undefined, events: KizukiEvent[]): string {
  const words = feedback?.reaction !== "yes" ? feedback?.words.trim() ?? "" : "";
  return words && !heavyStory(words) && !containsBookWords(words, events) && !hasInternalInstruction(words) && !/保存|預ける|忘れても大丈夫|一生のお守り|べき|診断/u.test(words) ? words : "";
}
