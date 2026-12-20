import { z } from "zod";
import { supabase } from "@/lib/server/clients";
import { latestVideo, signedViewUrls } from "@/lib/server/memories";
import { listOwnerBooks } from "@/lib/server/owners";
import { MAX_PAGES_PER_BOOK, packShelfBooks } from "@/lib/server/shelf-books";
import { jsonError, parseBody, requireMemory } from "@/lib/server/api";
import { indexPageId } from "@/lib/server/auth-proof";
import { after } from "next/server";
import { ensureBookSummary } from "@/lib/server/book-summary";

export const maxDuration = 120;

export type BoundTrip = { pageId: string; title: string | null; placeName: string | null; photo: string | null };
export type BindResult = { count: number; firstTime: boolean; trips: BoundTrip[] };

// 動画を見たあと、この旅をページに結ぶ（画面20 → 21）。
// 結んだ旅の数を返し、3つ目・6つ目のお祝い（画面22・24）に使う。お祝いは初めて結んだときだけ。
export async function POST(request: Request, ctx: RouteContext<"/api/p/[pageId]/bind">) {
  const { pageId } = await ctx.params;
  const memory = await requireMemory(pageId);
  if (memory instanceof Response) return memory;
  if (!(await parseBody(request, z.object({}))).success) return jsonError(400, "入力がおかしいみたい");

  let firstTime = false;
  if (memory.status === "simmering") {
    const video = await latestVideo(memory.id);
    if (video?.status !== "done") return jsonError(409, "動画ができてから、結ぼうね");
    const { data, error } = await supabase
      .from("memories")
      .update({ status: "served", updated_at: new Date().toISOString() })
      .eq("id", memory.id)
      .eq("status", "simmering")
      .select("id");
    if (error) return jsonError(500, "うまく結べなかったみたい。もう一度ためしてね");
    firstTime = data.length > 0;
  } else if (memory.status !== "served") {
    return jsonError(409, "まだ結ぶところじゃないよ");
  }

  const books = packShelfBooks(await listOwnerBooks(memory.owner_id));
  const book = books.find((b) => b.pages.some((p) => p.id === pageId));
  const bound = (book?.pages ?? []).filter((p) => p.status === "served");
  // 再送でも失敗の回復を試す。完成済みの同じ本はAIを呼ばない。
  if (book && bound.length === MAX_PAGES_PER_BOOK) after(() => ensureBookSummary(memory.owner_id, book.id).then(() => undefined));
  const photos = await signedViewUrls(bound.flatMap((p) => (p.photoPath ? [p.photoPath] : [])));
  const result: BindResult = {
    count: bound.length,
    firstTime,
    trips: bound.map((p) => ({
      pageId: indexPageId(memory.owner_id, p.id),
      title: p.title,
      placeName: p.placeName,
      photo: p.photoPath ? (photos.get(p.photoPath) ?? null) : null,
    })),
  };
  return Response.json(result);
}
