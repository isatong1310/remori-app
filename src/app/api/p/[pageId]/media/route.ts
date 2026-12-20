import { mediaStorage } from "@/lib/server/storage";
import { z } from "zod";
import { supabase } from "@/lib/server/clients";
import { jsonError, parseBody, requireMemory } from "@/lib/server/api";
import { listMedia } from "@/lib/server/memories";
import { MEDIA_LIMITS, MEDIA_TYPES } from "@/lib/trip";
import { acquireLock, releaseLock } from "@/lib/server/locks";

const RegisterMediaSchema = z.object({
  items: z
    .array(
      z.object({
        path: z.string().min(1),
        kind: z.enum(["photo", "video"]),
        takenAt: z.iso.datetime({ offset: true }).nullable().optional(),
        durationSec: z.number().positive().max(MEDIA_LIMITS.maxVideoSeconds).nullable().optional(),
      }),
    )
    .min(1)
    .max(40),
});

// 並びを手で直す：選んだ写真・動画のidを、並べたい順にすべて送る。
const OrderMediaSchema = z.object({ order: z.array(z.uuid()).min(1).max(MEDIA_LIMITS.maxItems) });
const DeleteMediaSchema = z.object({ id: z.uuid() });

// アップロードが終わった写真・動画を登録する。
export async function POST(request: Request, ctx: RouteContext<"/api/p/[pageId]/media">) {
  const { pageId } = await ctx.params;
  const memory = await requireMemory(pageId, true);
  if (memory instanceof Response) return memory;
  if (memory.status !== "collecting") return jsonError(409, "今は写真を追加できないよ");

  const parsed = await parseBody(request, RegisterMediaSchema);
  if (!parsed.success) return jsonError(400, "ファイルの情報がおかしいみたい");

  // 発行した「思い出ID/UUID.拡張子」の形だけを許可し、親フォルダ・URLエスケープ・写真メモを除外する。
  const items = parsed.data.items;
  for (const item of items) {
    const [folder, filename, extra] = item.path.split("/");
    const parts = filename?.split(".");
    if (folder !== memory.id || extra !== undefined || parts?.length !== 2 || !z.uuid().safeParse(parts[0]).success ||
        !Object.values(MEDIA_TYPES).some((type) => type.kind === item.kind && type.extension === parts[1])) {
      return jsonError(400, "ファイルの場所がおかしいみたい");
    }
    if (item.kind === "video" && item.durationSec == null) return jsonError(400, "ファイルの情報がおかしいみたい");
  }

  // 数えてから登録するまでの間に、ほかの登録が割りこまないよう、同じ旅の写真の追加は同時に1つだけ（10/18 Codexの見直し③）
  const lockName = `media-${memory.id}`;
  const token = await acquireLock(lockName, 310_000);
  if (!token) return jsonError(409, "ほかの操作で写真を追加しているよ。少し待ってから、もう一度ためしてね");
  try {
    return await registerMedia(memory.id, items);
  } finally {
    await releaseLock(lockName, token);
  }
}

async function registerMedia(memoryId: string, items: z.infer<typeof RegisterMediaSchema>["items"]) {
  // 返事だけ途切れたとき、同じファイルを再送しても重複して数えない。
  const existing = await listMedia(memoryId);
  const paths = new Set(existing.map((item) => item.storage_path));
  const additions = items.filter((item) => {
    if (paths.has(item.path)) return false;
    paths.add(item.path);
    return true;
  });
  const photos = existing.filter((item) => item.kind === "photo").length + additions.filter((item) => item.kind === "photo").length;
  const videos = existing.filter((item) => item.kind === "video").length + additions.filter((item) => item.kind === "video").length;
  if (photos > MEDIA_LIMITS.maxPhotos) return jsonError(400, `写真は${MEDIA_LIMITS.maxPhotos}枚までだよ`);
  if (videos > MEDIA_LIMITS.maxVideos) return jsonError(400, `動画は${MEDIA_LIMITS.maxVideos}本までだよ`);
  if (photos + videos > MEDIA_LIMITS.maxItems) return jsonError(400, `写真と動画は、あわせて${MEDIA_LIMITS.maxItems}までだよ`);
  if (additions.length === 0) return Response.json({ ok: true });

  // ブラウザの申告だけではなく、Storageに届いた実体の大きさと種類を確認する。
  for (const item of additions) {
    const { data, error } = await mediaStorage.from("media").finalizeUpload(item.path, MEDIA_LIMITS.maxFileBytes);
    if (error || !data || !data.size || !data.contentType) return jsonError(400, "ファイルの情報がおかしいみたい");
    if (data.size > MEDIA_LIMITS.maxFileBytes) return jsonError(413, "送れなかったので、動画は写真アプリで少し短くして、写真は別のものを選んでね。");
    const type = MEDIA_TYPES[data.contentType];
    if (type?.kind !== item.kind || !item.path.endsWith(`.${type.extension}`)) return jsonError(400, "ファイルの情報がおかしいみたい");
  }

  const { error } = await supabase.from("media").upsert(
    additions.map((item) => ({
      // 同じアップロードの同時再送も、主キーで一度だけ登録する。
      id: item.path.split("/")[1].split(".")[0],
      memory_id: memoryId,
      kind: item.kind,
      storage_path: item.path,
      taken_at: item.takenAt ?? null,
      duration_sec: item.durationSec ?? null,
    })),
    { onConflict: "id", ignoreDuplicates: true },
  );
  if (error) return jsonError(500, "うまく受け取れなかったよ。もう一度ためしてね");
  return Response.json({ ok: true });
}

// 並びを手で直す（撮った日時が分からないものを、本人が正しい場所へ動かす）。sort_order は写真メモの番号にもそのまま使われる。
export async function PATCH(request: Request, ctx: RouteContext<"/api/p/[pageId]/media">) {
  const { pageId } = await ctx.params;
  const memory = await requireMemory(pageId, true);
  if (memory instanceof Response) return memory;

  if (memory.status !== "collecting") return jsonError(409, "今は並びを変えられないよ");

  const parsed = await parseBody(request, OrderMediaSchema);
  if (!parsed.success) return jsonError(400, "入力がおかしいみたい");

  // この思い出の写真・動画をすべて、重ならずに並べたものだけ受け付ける。
  const existing = await listMedia(memory.id);
  const order = parsed.data.order;
  if (new Set(order).size !== order.length || order.length !== existing.length || !existing.every((m) => order.includes(m.id))) {
    return jsonError(409, "並びが変わったみたい。もう一度ためしてね");
  }
  for (const [i, id] of order.entries()) {
    const { error } = await supabase.from("media").update({ sort_order: i + 1 }).eq("id", id).eq("memory_id", memory.id);
    if (error) return jsonError(500, "うまく受け取れなかったよ。もう一度ためしてね");
  }
  return Response.json({ ok: true });
}

// 写真・動画を取り除く（Storageのファイルも消す）。
export async function DELETE(request: Request, ctx: RouteContext<"/api/p/[pageId]/media">) {
  const { pageId } = await ctx.params;
  const memory = await requireMemory(pageId, true);
  if (memory instanceof Response) return memory;
  if (memory.status !== "collecting") return jsonError(409, "今は写真を減らせないよ");

  const parsed = await parseBody(request, DeleteMediaSchema);
  if (!parsed.success) return jsonError(400, "入力がおかしいみたい");

  const lockName = `media-${memory.id}`;
  const token = await acquireLock(lockName, 310_000);
  if (!token) return jsonError(409, "ほかの操作で写真を追加しているよ。少し待ってから、もう一度ためしてね");
  try {
    const { data, error } = await supabase.from("media").select("storage_path")
      .eq("id", parsed.data.id).eq("memory_id", memory.id).maybeSingle();
    if (error) return jsonError(500, "消せなかったよ");
    if (data) {
      // 消せなかったときも本人が再試行できるよう、行はファイルの完全削除後に消す。
      const { error: markError } = await mediaStorage.markErasure(memory.id, data.storage_path.split("/")[1]);
      if (markError) return jsonError(500, "消せなかったよ");
      const { error: removeError } = await mediaStorage.from("media").purge([
        data.storage_path, `${data.storage_path}.incoming`, `${data.storage_path}.upload.json`,
      ]);
      if (removeError) return jsonError(500, "消せなかったよ");
      const { error: deleteError } = await supabase.from("media").delete().eq("id", parsed.data.id).eq("memory_id", memory.id);
      if (deleteError) return jsonError(500, "消せなかったよ");
    }
    return Response.json({ ok: true });
  } finally { await releaseLock(lockName, token); }
}
