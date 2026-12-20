import { mediaStorage } from "@/lib/server/storage";
import { z } from "zod";
import { supabase } from "@/lib/server/clients";
import { listMedia } from "@/lib/server/memories";
import { jsonError, parseBody, requireMemory } from "@/lib/server/api";
import { MEDIA_LIMITS, MEDIA_TYPES } from "@/lib/trip";
import { acquireLock, releaseLock } from "@/lib/server/locks";

// 届いたのに登録されていないファイル（途中で切れた送信の残り）も数える。やり直しの分として、上限の3倍までは置ける（10/18 Codexの見直し③）。
// 3時間をこえた残りは、ここで消してから数える。写真の登録（media/route.ts）と同じ鍵の中なので、登録と消すのが重ならない
const MAX_STORED = MEDIA_LIMITS.maxItems * 3;
const LEFTOVER_MS = 3 * 60 * 60 * 1000;
// アップロード用のURLは、1つの旅で2時間に100本まで（ふつうは20本。選び直しの分も含む）
const MAX_ISSUED = 100;
const ISSUE_WINDOW_MS = 2 * 60 * 60 * 1000;
const ledgerPath = (memoryId: string) => `locks/uploads-${memoryId}-ledger.json`;

const UploadRequestSchema = z.object({
  files: z
    .array(
      z.object({
        kind: z.enum(["photo", "video"]),
        contentType: z.string().regex(/^(image|video)\//),
        size: z.number().int().positive(),
      }),
    )
    .min(1)
    .max(40),
});

// 写真・動画をアップロードするための署名付きURLを発行する。本体は端末から直接S3の一時領域へ送る。
export async function POST(request: Request, ctx: RouteContext<"/api/p/[pageId]/uploads">) {
  const { pageId } = await ctx.params;
  const memory = await requireMemory(pageId, true);
  if (memory instanceof Response) return memory;
  if (memory.status !== "collecting") return jsonError(409, "今は写真を追加できないよ");

  const parsed = await parseBody(request, UploadRequestSchema);
  if (!parsed.success) return jsonError(400, "ファイルの情報がおかしいみたい");
  const { files } = parsed.data;

  if (files.some((file) => MEDIA_TYPES[file.contentType]?.kind !== file.kind)) {
    return jsonError(400, "ファイルの情報がおかしいみたい");
  }

  if (files.some((f) => f.size > MEDIA_LIMITS.maxFileBytes)) {
    return jsonError(413, "送れなかったので、動画は写真アプリで少し短くして、写真は別のものを選んでね。");
  }

  const existing = await listMedia(memory.id);
  const photoCount = existing.filter((m) => m.kind === "photo").length + files.filter((f) => f.kind === "photo").length;
  const videoCount = existing.filter((m) => m.kind === "video").length + files.filter((f) => f.kind === "video").length;
  if (photoCount > MEDIA_LIMITS.maxPhotos) return jsonError(400, `写真は${MEDIA_LIMITS.maxPhotos}枚までだよ`);
  if (videoCount > MEDIA_LIMITS.maxVideos) return jsonError(400, `動画は${MEDIA_LIMITS.maxVideos}本までだよ`);
  if (photoCount + videoCount > MEDIA_LIMITS.maxItems) return jsonError(400, `写真と動画は、あわせて${MEDIA_LIMITS.maxItems}までだよ`);

  // 同じ旅の写真の追加は、同時に1つだけ（数えてから発行するまでの間に、ほかの発行が割りこまない）
  const lockName = `media-${memory.id}`;
  const token = await acquireLock(lockName, 310_000);
  if (!token) return jsonError(409, "ほかの操作で写真を追加しているよ。少し待ってから、もう一度ためしてね");
  try {
    const { data: stored, error: listError } = await mediaStorage.from("media").list(memory.id);
    if (listError) return jsonError(500, "アップロードの準備に失敗したよ");
    const { data: registeredNow, error: mediaError } = await supabase.from("media").select("storage_path").eq("memory_id", memory.id);
    if (mediaError) return jsonError(500, "アップロードの準備に失敗したよ");
    const registered = new Set((registeredNow ?? []).map((m) => m.storage_path));
    const storedFiles = (stored ?? []).filter((f) => f.id !== null && !f.name.startsWith("_") && !f.name.endsWith(".upload.json"));
    const old = storedFiles.filter((f) => !registered.has(`${memory.id}/${f.name}`) && Date.now() - Date.parse(f.created_at ?? "") > LEFTOVER_MS);
    const oldManifests = (stored ?? []).filter((f) => f.name.endsWith(".upload.json") && Date.now() - Date.parse(f.created_at ?? "") > LEFTOVER_MS);
    if (old.length || oldManifests.length) {
      const { error: removeError } = await mediaStorage.from("media").remove([...old, ...oldManifests].map((f) => `${memory.id}/${f.name}`));
      if (removeError) return jsonError(500, "アップロードの準備に失敗したよ");
    }
    const storedCount = storedFiles.length - old.length;
    if (storedCount + files.length > MAX_STORED) return jsonError(400, `写真と動画は、あわせて${MEDIA_LIMITS.maxItems}までだよ`);

    const { data: ledgerFile, error: ledgerReadError } = await mediaStorage.from("media").download(ledgerPath(memory.id));
    // ないときだけ data:null。権限・通信障害では上限を数え直さず止める。
    if (ledgerReadError) {
      return jsonError(503, "アップロードの準備に失敗したよ。少ししてから、もう一度ためしてね");
    }
    const ledger = JSON.parse((await ledgerFile?.text()) ?? "null") as { since: number; issued: number } | null;
    const current = ledger && Date.now() - ledger.since < ISSUE_WINDOW_MS ? ledger : { since: Date.now(), issued: 0 };
    if (current.issued + files.length > MAX_ISSUED) return jsonError(429, "写真の送りなおしが多すぎるみたい。少し時間をおいてから、もう一度ためしてね");
    const next = { since: current.since, issued: current.issued + files.length };
    const { error: ledgerError } = await mediaStorage.from("media").upload(ledgerPath(memory.id), JSON.stringify(next), { contentType: "application/json", upsert: true });
    if (ledgerError) return jsonError(500, "アップロードの準備に失敗したよ");

    const uploads = [];
    for (const file of files) {
      const ext = MEDIA_TYPES[file.contentType].extension;
      const path = `${memory.id}/${crypto.randomUUID()}.${ext}`;
      const { data, error } = await mediaStorage.from("media").createSignedUploadUrl(path, { size: file.size, contentType: file.contentType });
      if (error || !data) return jsonError(500, "アップロードの準備に失敗したよ");
      uploads.push({ path: data.path, signedUrl: data.signedUrl });
    }
    return Response.json({ uploads });
  } finally {
    await releaseLock(lockName, token);
  }
}
