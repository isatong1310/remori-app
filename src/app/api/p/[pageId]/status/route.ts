import { z } from "zod";
import { supabase } from "@/lib/server/clients";
import { listMedia } from "@/lib/server/memories";
import { jsonError, parseBody, requireMemory } from "@/lib/server/api";

const TransitionSchema = z.object({ to: z.enum(["collecting", "cooking"]) });

// 次の段階へ進める。旅行前登録 → 写真を選ぶ → 話す（振り返り）。
export async function POST(request: Request, ctx: RouteContext<"/api/p/[pageId]/status">) {
  const { pageId } = await ctx.params;

  const parsed = await parseBody(request, TransitionSchema);
  if (!parsed.success) return jsonError(400, "入力がおかしいみたい");
  const { to } = parsed.data;
  const memory = await requireMemory(pageId, to === "collecting");
  if (memory instanceof Response) return memory;

  // 更新は届いて返事だけ途切れた場合、同じ段階への再送は成功として返す。
  if (memory.status === to) return Response.json({ status: to });

  const allowedFrom = to === "collecting" ? "registered" : "collecting";
  if (memory.status !== allowedFrom) return jsonError(409, "その段階には進めないよ");

  if (to === "cooking" && (await listMedia(memory.id)).length === 0) {
    return jsonError(400, "写真か動画を1つ以上えらんでね");
  }

  const { data, error } = await supabase
    .from("memories")
    .update({ status: to, updated_at: new Date().toISOString() })
    .eq("id", memory.id)
    .eq("status", allowedFrom)
    .select("id");
  if (error) return jsonError(500, "うまく受け取れなかったよ。もう一度ためしてね");
  if (data.length === 0) return jsonError(409, "その段階には進めないよ");
  return Response.json({ status: to });
}
