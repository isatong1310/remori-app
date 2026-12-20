import { z } from "zod";
import { jsonError, parseBody, requireMemory } from "@/lib/server/api";
import { currentUser } from "@/lib/server/auth";
import { openedFromRemori } from "@/lib/server/remori";
import { reactToHypothesis } from "@/lib/server/cooking/hypothesis-note";
import { kizukiHome, reactToChange } from "@/lib/server/kizuki/self";
import { carryInsight, makeInsight } from "@/lib/server/kizuki/insight";
import { loadBaseline, saveBaseline } from "@/lib/server/kizuki/baseline";
import { supabase } from "@/lib/server/clients";
import { BaselineAnswers } from "@/lib/server/kizuki/thread";
import { FeedbackReason } from "@/lib/server/kizuki/feedback";
import { pendingQuestion } from "@/lib/server/kizuki/talk";

// REMORIの底での、変化の確かめ（docs/inner-design/kizuki.md 13）。REMORIの底にタッチしたあと30分だけ（ホームと同じ）。
// react：変化の候補に「合ってる・ちょっと違う・違う」（AIは使わない）
// carry_insight：「いまのきみ」の問いを、次の旅に持っていく（keep）か、今回はいい（skip）か
const Request = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("retry_insight") }),
  z.object({ kind: z.literal("react"), key: z.string().min(1).max(200), reaction: z.enum(["yes", "partly", "no"]), words: z.string().trim().max(300).optional(), reason: FeedbackReason.optional() }),
  z.object({ kind: z.literal("carry_insight"), insightId: z.uuid(), choice: z.enum(["keep", "skip"]), initialLeaning: z.enum(["a","b","both","neither","unclear"]).optional() }),
  // 旅の前のきみ（旅を結ぶ前に、4つから選ぶ）
  z.object({ kind: z.literal("baseline"), answers: BaselineAnswers }),
]);
const NO_STORE = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  if (!(await openedFromRemori())) return jsonError(403, "ぼくの底に、もう一度タッチしてね。", "NOT_OPENED");
  const parsed = await parseBody(request, Request);
  if (!parsed.success) return jsonError(400, "入力がおかしいみたい");
  const input = parsed.data;
  if (input.kind === "retry_insight") {
    if (!await makeInsight(user.id, true)) return jsonError(409, "今回はまだ作れなかったよ。回数の上限に達したときも、ここで知らせるね。");
    return Response.json({ ok: true, kizuki: await kizukiHome(user.id) }, { headers: NO_STORE });
  }
  if (input.kind === "baseline") {
    const saved = await saveBaseline(user.id, input.answers);
    if (!saved) return jsonError(409, "もう教えてもらっているよ。ホームを開き直してね");
    return Response.json({ ok: true, text: "ありがとう。思い出を結んだら、この答えとくらべるね。" }, { headers: NO_STORE });
  }
  if (input.kind === "carry_insight") {
    const done = await carryInsight(user.id, input.insightId, input.choice, input.initialLeaning);
    if (!done) return jsonError(409, "ホームを開き直してね");
    return Response.json({ ok: true, text: input.choice === "keep" ? "うん。次の思い出のとき、また聞くね。" : "わかった。" }, { headers: NO_STORE });
  }
  if (input.key.startsWith("note:") && input.reaction === "partly" && !input.words) return jsonError(400, "きみの言葉で、少し教えてね");
  const ok = input.key.startsWith("note:")
    ? await reactToHypothesis(user.id, input.key.slice(5), input.reaction, input.words)
    : await reactToChange(user.id, input.key, input.reaction, input.words, input.reason);
  if (!ok) return jsonError(409, "その気づきは、もう新しくなっているみたい。ホームを開き直してね");
  return Response.json({ ok: true, ...(input.key.startsWith("insight:") ? { kizuki: await kizukiHome(user.id) } : {}) }, { headers: NO_STORE });
}

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  if (!(await openedFromRemori())) return jsonError(403, "ぼくの底に、もう一度タッチしてね。", "NOT_OPENED");
  // 最初の振り返りの入口だけを調べる。ホームの生成処理やAIは呼ばない。
  if (new URL(request.url).searchParams.get("baseline") === "1") {
    const [before, finished] = await Promise.all([
      loadBaseline(user.id),
      supabase.from("memories").select("id", { count: "exact", head: true }).eq("owner_id", user.id).in("status", ["simmering", "served"]),
    ]);
    if (finished.error) throw finished.error;
    return Response.json({ eligible: !before && finished.count === 0 }, { headers: NO_STORE });
  }
  const pageId = new URL(request.url).searchParams.get("pageId");
  let memoryId: string | undefined;
  if (pageId && pageId !== "new") {
    const memory = await requireMemory(pageId, true);
    if (memory instanceof Response) return memory;
    memoryId = memory.id;
  }
  const row = await pendingQuestion(user.id, memoryId);
  return Response.json({question:row?.question ?? null}, {headers:NO_STORE});
}
