import { createHash } from "node:crypto";
import { z } from "zod";
import { supabase } from "@/lib/server/clients";
import { jsonError, parseBody, requireMemory } from "@/lib/server/api";
import { acquireLock, releaseLock } from "@/lib/server/locks";

// 失敗した注文から次のIDを決める。返事の紛失・鍵の期限切れでも同じ再注文を二重に作らない。
function retryId(id: string) {
  const hex = createHash("sha256").update(`render-retry:${id}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export async function POST(request: Request, ctx: RouteContext<"/api/p/[pageId]/retry-video">) {
  const { pageId } = await ctx.params;
  const memory = await requireMemory(pageId);
  if (memory instanceof Response) return memory;
  if (!(await parseBody(request, z.object({}).strict())).success) return jsonError(400, "入力がおかしいみたい");
  if (memory.status !== "simmering") return jsonError(409, "今は動画をつくり直せないよ");
  const name = `render-retry-${memory.id}`;
  const token = await acquireLock(name, 60_000);
  if (!token) return jsonError(409, "注文を確かめているよ。少し待ってね");
  try {
    const [active, latest, first, recipe] = await Promise.all([
      supabase.from("render_jobs").select("id").eq("memory_id", memory.id).in("status", ["queued", "rendering", "done"]).limit(1),
      supabase.from("render_jobs").select("id,status").eq("memory_id", memory.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("render_jobs").select("id").eq("memory_id", memory.id).order("created_at", { ascending: true }).limit(1).maybeSingle(),
      supabase.from("recipes").select("plan").eq("memory_id", memory.id).maybeSingle(),
    ]);
    for (const result of [active, latest, first, recipe]) if (result.error) throw result.error;
    if (active.data?.length) return Response.json({ ok: true });
    if (latest.data?.status !== "failed" || !recipe.data?.plan) return jsonError(409, "動画の構成を確かめられないよ。お問い合わせで教えてね");
    const { count, error } = await supabase.from("render_jobs").select("id", { count: "exact", head: true })
      .eq("memory_id", memory.id).neq("id", first.data!.id).gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
    if (error) throw error;
    if (count === null || count >= 3) return jsonError(429, "つくり直せるのは、24時間に3回までだよ。時間をおいてためしてね", "TOO_MANY");
    // 会話・recipes.plan・思い出の状態は変更しない。係が読む通常のqueued注文だけを作る。
    const inserted = await supabase.from("render_jobs").insert({ id: retryId(latest.data.id), memory_id: memory.id, status: "queued" });
    if (inserted.error && inserted.error.code !== "23505") throw inserted.error;
    return Response.json({ ok: true });
  } finally {
    await releaseLock(name, token);
  }
}
