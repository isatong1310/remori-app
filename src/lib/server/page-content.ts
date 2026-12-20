import "server-only";
import { getMemory, latestVideo, listMedia, savedQuote, signedViewUrls } from "./memories";
import { chatItems } from "./cooking/history";
import { supabase } from "./clients";
import { remoriOpenSeconds } from "./remori";
import { redirect } from "next/navigation";
import { wordReviewOf } from "@/lib/word-review";

// 話したあとの「この旅のページ」（10/24 社長「話した後に結果をどういうふうに記載するのか」→「すべて合理的に考えて」）。
// 話す前に出す「この旅で話すこと ①いちばん残したい場面 ②この旅のきみ ③残したい理由」の答えを、本の1ページの形で返す。
// 言葉は動画と同じく、本人の言葉と照合したものだけ（recipes.plan の quote・keep_quote）。本のページの中だけで見せる
export type TripSummary = {
  peakMediaId: string | null;
  peakWords: string;
  self: { label: string; reaction: "yes" | "partly" | "no" | null; words: string } | null;
  keep: string;
};
async function tripSummary(memoryId: string): Promise<TripSummary | null> {
  const [recipe, insight] = await Promise.all([
    supabase.from("recipes").select("plan").eq("memory_id", memoryId).maybeSingle(),
    supabase.from("insights").select("hypothesis, reaction, user_words, created_at").eq("memory_id", memoryId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (recipe.error) throw recipe.error;
  if (insight.error) throw insight.error;
  const plan = recipe.data?.plan as { peak_media_id?: string | null; quote?: string; keep_quote?: string; scenes?: { media_id: string; caption?: string; said?: boolean }[] } | null;
  if (!plan) return null;
  const peakMediaId = plan.peak_media_id ?? plan.scenes?.at(-1)?.media_id ?? null;
  // 場面の一言は、本人の言葉と確かめたもの（said）だけ。写真メモの言葉は「」で本人の言葉のように出さない
  const scene = plan.scenes?.find((s) => s.media_id === peakMediaId);
  const caption = scene?.said ? scene.caption ?? "" : "";
  const row = insight.data as { hypothesis: string | null; reaction: string | null; user_words: string | null } | null;
  const label = row?.hypothesis?.split("｜")[0]?.trim() ?? "";
  const reaction = row?.reaction === "yes" || row?.reaction === "partly" || row?.reaction === "no" ? row.reaction : null;
  return {
    peakMediaId,
    peakWords: plan.quote?.trim() || caption.trim(),
    self: label ? { label, reaction, words: row?.user_words?.trim() ?? "" } : null,
    keep: plan.keep_quote?.trim() ?? "",
  };
}

// 本のページの中身（持ち主だけが見るもの）。ウェブの /p/{pageId} と、アプリの GET /api/p/{pageId}/view で同じものを使う。
// 呼ぶ前に pageAccess で持ち主か確かめること。
export async function ownerPageContent(pageId: string, ownerId: string) {
  // ウェブの直リンクも同じ条件。APIは先に403を返し、ウェブはREMORIの入口へ戻す。
  const seconds = await remoriOpenSeconds();
  if (!seconds) redirect("/home");
  const memory = await getMemory(pageId, ownerId);
  if (!memory) return { memory: null, media: [], chat: [], video: null, quote: null, summary: null };
  const rows = await listMedia(memory.id);
  const urls = await signedViewUrls(rows.map((r) => r.storage_path), seconds);
  const media = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    url: urls.get(r.storage_path) ?? "",
    takenAt: r.taken_at ?? null,
    durationSec: r.duration_sec ?? null,
  }));
  const [chat, video, quote, summary, revisit, recipe] = await Promise.all([
    ["cooking", "simmering", "served"].includes(memory.status) ? chatItems(memory.id) : [],
    ["simmering", "served"].includes(memory.status) ? latestVideo(memory.id) : null,
    memory.status === "served" ? savedQuote(memory.id) : null,
    ["simmering", "served"].includes(memory.status) ? tripSummary(memory.id).catch(() => null) : null,
    memory.status === "served" ? supabase.from("revisits").select("answer,created_at").eq("memory_id", memory.id).order("created_at", { ascending: false }).limit(1).maybeSingle() : null,
    memory.status === "simmering" ? supabase.from("recipes").select("plan").eq("memory_id", memory.id).maybeSingle() : null,
  ]);
  if (revisit?.error) throw revisit.error;
  if (recipe?.error) throw recipe.error;
  const review = wordReviewOf(recipe?.data?.plan);
  return { memory, media, chat, video, quote, summary, revisit: revisit?.data ?? null, wordReview: review?.state === "pending" ? review : null };
}
