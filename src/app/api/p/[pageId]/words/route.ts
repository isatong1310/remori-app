import { z } from "zod";
import { supabase } from "@/lib/server/clients";
import { jsonError, parseBody, requireMemory } from "@/lib/server/api";
import { acquireLock, releaseLock } from "@/lib/server/locks";
import { wordReviewOf } from "@/lib/word-review";
import { reviewVideoPreferences } from "@/lib/server/cooking/video-preferences";
import { reviewedRenderId } from "@/lib/server/render-order.mjs";
import { reviewedQuality } from "@/lib/server/cooking/quality";
import { loadMaterialBook, saveMaterialBook } from "@/lib/server/cooking/material-store";
import { reviewedMaterials } from "@/lib/server/cooking/word-materials";
import { finishEdit } from "@/lib/server/cooking/editing";
import { listMedia } from "@/lib/server/memories";

const Words = z.object({ quote: z.string().trim().max(120), keep_quote: z.string().trim().max(60),
  preferences: z.object({ pace: z.enum(["natural", "brisk", "gentle"]), length: z.enum(["auto", "short", "full"]), music: z.enum(["warm", "bright", "calm", "none"]).optional() }).strict().optional(),
  speech: z.array(z.object({ id: z.string().max(200), text: z.string().trim().max(160), confirmed: z.boolean() }).strict()).max(3).optional() }).strict();

async function save(request: Request, ctx: RouteContext<"/api/p/[pageId]/words">, confirm: boolean) {
  const { pageId } = await ctx.params;
  // 持ち主とREMORIの30分の開きを、読む前・直す前に確かめる。
  const memory = await requireMemory(pageId);
  if (memory instanceof Response) return memory;
  const input = await parseBody(request, Words);
  if (!input.success) return jsonError(400, "言葉の長さを、もう一度確かめてね");
  if (memory.status === "served") return jsonError(409, "先に届いた内容で、もう動画を結んでいるよ", "ALREADY_CONFIRMED");
  if (memory.status !== "simmering") return jsonError(409, "今は動画の言葉を直すところじゃないよ");
  const name = `chat-${memory.id}`;
  const token = await acquireLock(name, 60_000);
  if (!token) return jsonError(409, "言葉を確かめているよ。少し待ってね");
  try {
    const recipe = await supabase.from("recipes").select("plan").eq("memory_id", memory.id).maybeSingle();
    if (recipe.error) throw recipe.error;
    const plan = recipe.data?.plan;
    const review = wordReviewOf(plan);
    if (!review) return jsonError(409, "確かめる言葉が見つからなかったよ");
    if (input.data.speech?.some((s) => !review.speech?.some((item) => item.id === s.id))
      || new Set(input.data.speech?.map((s) => s.id)).size !== (input.data.speech?.length ?? 0)) return jsonError(400, "確かめる声が見つからなかったよ");
    const alreadyConfirmed = review.state === "confirmed";
    // 返信だけ途切れた再送でも、後から編集された内容を受理したことにはしない。
    // 旧アプリの省略項目は保存済み値で補い、同じ注文の再送は引き続き成功にする。
    const accepted = reviewVideoPreferences(review, { quote: review.quote, keep_quote: review.keep_quote }, true);
    const requested = reviewVideoPreferences(review, input.data, true);
    const changed = accepted.quote !== requested.quote || accepted.keep_quote !== requested.keep_quote
      || JSON.stringify({ ...accepted.preferences, music: accepted.preferences.music ?? 'warm' }) !== JSON.stringify({ ...requested.preferences, music: requested.preferences.music ?? 'warm' })
      || JSON.stringify(accepted.speech ?? []) !== JSON.stringify(requested.speech ?? []);
    if (review.state === "pending") {
      const next = reviewVideoPreferences(review, input.data, confirm);
      let edit = plan.edit;
      if (confirm && plan.materials_version === 1) {
        const book = await loadMaterialBook(memory.id);
        // 古い構成で注文すると、いま確かめた言葉と仕上がりの希望が反映されない。
        if (!book) return jsonError(503, "素材を確認できなかったよ。少し待って、もう一度つくってみてね");
        const confirmed = reviewedMaterials(book, next);
        await saveMaterialBook(confirmed);
        edit = finishEdit(confirmed, await listMedia(memory.id), { ...plan, quote: next.quote, keep_quote: next.keep_quote, preferences: next.preferences, insight_label: plan.insight_confirmed ? plan.insight_label : "" });
      }
      // 本人の手で選び直した・直した言葉。AIの照合に戻して捨てない。
      const quality = reviewedQuality(plan.quality, input.data.keep_quote, next.edited);
      const updated = await supabase.from("recipes").update({ plan: { ...plan, quote: next.quote, keep_quote: next.keep_quote, word_review: next, ...(edit ? { edit } : {}), ...(quality ? { quality } : {}) } }).eq("memory_id", memory.id);
      if (updated.error) throw updated.error;
    }
    if (confirm || alreadyConfirmed) {
      // 言葉の確定後、注文の保存だけ失敗していた場合も、先の一件を確実に届ける。
      const order = await supabase.from("render_jobs").insert({ id: reviewedRenderId(memory.id), memory_id: memory.id });
      if (order.error && order.error.code !== "23505") throw order.error;
    }
    if (alreadyConfirmed && (!confirm || changed)) return jsonError(409, "先に届いた内容で、受け付けているよ。あとからの変更は反映されていないよ", "ALREADY_CONFIRMED");
    return Response.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } finally { await releaseLock(name, token); }
}

export const PATCH = (request: Request, ctx: RouteContext<"/api/p/[pageId]/words">) => save(request, ctx, false);
export const POST = (request: Request, ctx: RouteContext<"/api/p/[pageId]/words">) => save(request, ctx, true);
