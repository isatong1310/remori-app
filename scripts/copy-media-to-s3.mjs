// 今の Supabase Storage（media・dishes）にある写真・動画を、同じ名前で AWS の S3（MEDIA_BUCKET）に写す（1031_08、10/31 社長「AWS に全部移行して」）。
// media の <path> → media/<path>、dishes の <path> → dishes/<path>。Supabase 側は消さない（読み取りの戻り先として残す）。
// 実行: node --env-file=.env.local scripts/copy-media-to-s3.mjs [--dry]
// - すでに S3 にあるものは写さない。S3 で消したもの（削除の印）も写さない（本人が消したものを戻さない）。何度流しても同じ結果になる
// - locks/ は Supabase に残す（同時に1つだけの鍵、1031_08 の6）ので写さない
// - 作った時刻は remori-created-at に元の時刻を入れる（後片づけが、写した日を作った日と取りちがえない。media-storage.mjs）
// 順番：置き場所を作る → これで写す → S3 を読む版を本番に → もう一度これで差分を写す → Supabase から読む戻り先を外す
import { createClient } from "@supabase/supabase-js";
import { S3Client, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";

const dry = process.argv.includes("--dry");
const Bucket = process.env.MEDIA_BUCKET;
if (!Bucket) {
  console.error("MEDIA_BUCKET がありません（.env.local に remori-media-<AWS_ACCOUNT_ID> を入れる）");
  process.exit(1);
}
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const s3 = new S3Client({ region: process.env.AWS_REGION ?? "ap-northeast-1" });

async function listAll(bucket, folder) {
  const files = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage.from(bucket).list(folder, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(`${bucket}/${folder} を読めませんでした`);
    for (const item of data ?? []) {
      const path = folder ? `${folder}/${item.name}` : item.name;
      if (item.id === null) files.push(...(await listAll(bucket, path)));
      else files.push({ path, item });
    }
    if ((data ?? []).length < 1000) return files;
  }
}

// ある＝"present"、削除の印＝"deleted"、ない＝null
async function state(Key) {
  try {
    await s3.send(new HeadObjectCommand({ Bucket, Key }));
    return "present";
  } catch (e) {
    if (e?.$metadata?.httpStatusCode !== 404) throw e;
    return e?.$response?.headers?.["x-amz-delete-marker"] === "true" ? "deleted" : null;
  }
}

const total = { copied: 0, present: 0, deleted: 0, bytes: 0, failed: 0 };
for (const bucket of ["media", "dishes"]) {
  const files = (await listAll(bucket, "")).filter(({ path }) => !(bucket === "media" && path.startsWith("locks/")));
  console.log(`${bucket}: ${files.length} こ`);
  for (const { path, item } of files) {
    const Key = `${bucket}/${path}`;
    try {
      const now = await state(Key);
      if (now) {
        total[now] += 1;
        continue;
      }
      const size = item.metadata?.size ?? 0;
      if (dry) {
        total.copied += 1;
        total.bytes += size;
        continue;
      }
      const { data, error } = await supabase.storage.from(bucket).download(path);
      if (error || !data) throw new Error("読めませんでした");
      const Body = Buffer.from(await data.arrayBuffer());
      await s3.send(new PutObjectCommand({
        Bucket, Key, Body,
        ContentType: item.metadata?.mimetype || data.type || "application/octet-stream",
        Metadata: { "remori-created-at": item.created_at ?? new Date().toISOString() },
        IfNoneMatch: "*", // 写している間に、新しいアプリが同じ名前で置いたものを上書きしない
      }));
      total.copied += 1;
      total.bytes += Body.length;
    } catch (e) {
      if (e?.$metadata?.httpStatusCode === 412) { total.present += 1; continue; }
      total.failed += 1;
      console.log(`  写せなかった: ${Key}（${e?.name ?? "error"}）`);
    }
  }
}
console.log(`${dry ? "（試し）写す" : "写した"}: ${total.copied} こ・${(total.bytes / 1024 / 1024).toFixed(1)}MB／もうある: ${total.present}／S3で消したもの: ${total.deleted}／失敗: ${total.failed}`);
if (total.failed) process.exit(1);
