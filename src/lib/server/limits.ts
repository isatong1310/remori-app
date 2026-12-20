import "server-only";
import { supabase } from "./clients";

// AIの費用が止まらなくならないための安全弁（10/18 Codexの見直し②）。ふつうの使い方では届かない数にしてある。
// 実測（10/18）：1つの旅で会話は約11回・写真の準備1回、費用は0.1〜0.2ドル。1人の1日の最大は0.21ドル、1分の最大は3回。
// 記録（ai_usage）を数えるので、同時に送られた分は少しこえることがある。同じ旅の同時の呼び出しは locks.ts で止める。
export const AI_LIMITS = {
  perMinute: 10, // 1人が1分に呼べるAIの回数（会話・写真の準備・記録カード・記憶ノート）
  perDayUsd: 3, // 1人の24時間の費用
  chatPerTrip: 40, // 1つの旅の、24時間の会話の回数（翌日には戻る。上限で旅が止まったままにならない）
  prepPerTrip: 5, // 1つの旅の、24時間の写真の準備の回数（失敗のやり直しを含む）
  // REMORIの底のたとえ話（kizuki）。1回のたとえ話は本人が話すのが8回まで、1回の返事でAIを呼ぶのは2回まで（問いの作り直し）。
  // 同じ旅をきっかけにしたたとえ話は1回だけなので、24時間で16回あれば足りる（docs/inner-design/kizuki.md）
  talkPerTrip: 16,
  insightPerTrip: 2, // 「いまのきみ」は旅1つに1回の確保の中で、作り直しを1回まで（最大2回）。翌日も戻さず、確保行を導入する前の利用記録も数える。
};

export type AiLimit = "perMinute" | "perDay" | "perTrip";

export async function aiLimitReached(ownerId: string, memoryId: string, kind: "chat" | "prep" | "talk" | "insight" | "book_summary" | "owner_note"): Promise<AiLimit | null> {
  const now = Date.now();
  const tripUsage = supabase.from("ai_usage").select("id", { count: "exact", head: true }).eq("memory_id", memoryId).eq("kind", kind);
  const [minute, day, trip] = await Promise.all([
    supabase.from("ai_usage").select("id", { count: "exact", head: true }).eq("owner_id", ownerId).gte("created_at", new Date(now - 60_000).toISOString()),
    supabase.from("ai_usage").select("cost_usd").eq("owner_id", ownerId).gte("created_at", new Date(now - 86_400_000).toISOString()),
    kind === "insight" ? tripUsage : tripUsage.gte("created_at", new Date(now - 86_400_000).toISOString()),
  ]);
  for (const r of [minute, day, trip]) if (r.error) throw r.error;
  if ((minute.count ?? 0) >= AI_LIMITS.perMinute) return "perMinute";
  const spent = (day.data ?? []).reduce((sum, row) => sum + Number(row.cost_usd ?? 0), 0);
  if (spent >= AI_LIMITS.perDayUsd) return "perDay";
  if ((trip.count ?? 0) >= (kind === "book_summary" || kind === "owner_note" ? 3 : kind === "chat" ? AI_LIMITS.chatPerTrip : kind === "talk" ? AI_LIMITS.talkPerTrip : kind === "insight" ? AI_LIMITS.insightPerTrip : AI_LIMITS.prepPerTrip)) return "perTrip";
  return null;
}

export const AI_LIMIT_MESSAGES: Record<AiLimit, string> = {
  perMinute: "続けて送られたので、少し止めているよ。1分ほどしてから、もう一度送ってね",
  perDay: "今日の分の上限に届いたよ。明日、続きから話せるよ",
  perTrip: "この思い出で今日話せる回数の上限に届いたよ。明日、続きから話せるよ",
};
