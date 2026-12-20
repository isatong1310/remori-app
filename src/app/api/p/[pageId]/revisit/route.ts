import { createHash } from "node:crypto";
import { z } from "zod";
import { supabase } from "@/lib/server/clients";
import { jsonError, parseBody, requireMemory } from "@/lib/server/api";

const RevisitSchema = z.object({ answer: z.string().trim().min(1).max(500), requestId: z.uuid().optional() });

// 本文や日付ではなく、本人が押した一回の送信に結ぶ。同じ言葉を別の日に答える余地は残す。
function answerId(memoryId: string, requestId: string) {
  const hex = createHash("sha256").update(`revisit:${memoryId}:${requestId}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// また出会う：動画を結んだあとにページへタッチしたときの「今振り返ると、どう？」への答え。
// 答えはREMORIの記憶になり、次の旅の振り返りで「時間がたってからの本人のことば」として使う。
export async function POST(request: Request, ctx: RouteContext<"/api/p/[pageId]/revisit">) {
  const { pageId } = await ctx.params;
  const memory = await requireMemory(pageId);
  if (memory instanceof Response) return memory;
  if (memory.status !== "served") return jsonError(409, "まだ動画を結んでいないよ");

  const parsed = await parseBody(request, RevisitSchema);
  if (!parsed.success) return jsonError(400, "ひとこと書いてね");

  const id = parsed.data.requestId ? answerId(memory.id, parsed.data.requestId) : undefined;
  const { data, error } = await supabase.from("revisits").insert({ ...(id ? { id } : {}), memory_id: memory.id, answer: parsed.data.answer }).select("answer,created_at").single();
  if (id && error?.code === "23505") {
    // 保存後に返信だけが途切れた再送。時刻も原文も最初の回答を返し、次の旅へ二重に渡さない。
    const saved = await supabase.from("revisits").select("answer,created_at").eq("id", id).eq("memory_id", memory.id).maybeSingle();
    if (saved.error || !saved.data) return jsonError(500, "届いた答えを、いまは確かめられなかったよ。もう一度ためしてね");
    if (saved.data.answer !== parsed.data.answer) return jsonError(409, "前の答えが届いているよ。思い出を開き直して、確かめてね");
    return Response.json({ ok: true, revisit: saved.data });
  }
  if (error) return jsonError(500, "うまく受け取れなかったよ。もう一度ためしてね");
  return Response.json({ ok: true, revisit: data });
}
