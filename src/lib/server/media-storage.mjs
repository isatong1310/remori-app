import {
  S3Client, HeadObjectCommand, GetObjectCommand, PutObjectCommand,
  ListObjectsV2Command, ListObjectVersionsCommand, DeleteObjectsCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createLegacyMedia } from "./legacy-media.mjs";

export const UPLOAD_SECONDS = 2 * 60 * 60;
const ENVELOPE_BYTES = 64 * 1024;
const missing = (e) => e?.name !== "NoSuchBucket" && (e?.$metadata?.httpStatusCode === 404 || ["NotFound", "NoSuchKey"].includes(e?.name));
const conflict = (e) => e?.$metadata?.httpStatusCode === 412;
const safe = async (operation) => {
  try { return { data: await operation(), error: null }; }
  catch { return { data: null, error: new Error("ファイル置き場の操作に失敗しました") }; }
};

// Next.js と動画の係が同じ部品を使う。テストでは client と sign を差し替え、実物には接続しない。
export function createMediaStorage({ legacy, client, sign = getSignedUrl, bucket = () => process.env.MEDIA_BUCKET } = {}) {
  let s3 = client;
  const old = createLegacyMedia(legacy);
  function connection() {
    const Bucket = typeof bucket === "function" ? bucket() : bucket;
    if (!Bucket) throw new Error("MEDIA_BUCKET がありません");
    s3 ??= new S3Client({ region: process.env.AWS_REGION ?? "ap-northeast-1", requestChecksumCalculation: "WHEN_REQUIRED" });
    return { Bucket, client: s3 };
  }
  function key(area, path) {
    if (!["media", "dishes"].includes(area) || !path || path.startsWith("/") || path.split("/").some((part) => !part || part === "." || part === "..")) throw new Error("ファイルの場所が不正です");
    return `${area}/${path}`;
  }
  async function send(Command, input) {
    const { Bucket, client } = connection();
    // S3への写しはLastModifiedが移行日になる。自分で作った時刻を別に持ち、古い試しの写真を後片づけで誤って消さない。
    const metadata = Command === PutObjectCommand ? { Metadata: { "remori-created-at": new Date().toISOString() } } : {};
    return client.send(new Command({ Bucket, ...metadata, ...input }));
  }
  async function head(Key) {
    try { return await send(HeadObjectCommand, { Key }); }
    catch (e) {
      if (!missing(e)) throw e;
      // 削除の印は「まだ写していない」と区別し、旧コピーを復活させない。
      return e?.$response?.headers?.["x-amz-delete-marker"] === "true" ? { DeleteMarker: true } : null;
    }
  }
  async function bytes(Key, maximum, VersionId) {
    const result = await send(GetObjectCommand, { Key, VersionId });
    const body = result.Body;
    try {
      if ((result.ContentLength ?? 0) > maximum) throw new Error("ファイルが大きすぎます");
      const chunks = []; let size = 0;
      for await (const chunk of body) {
        size += chunk.length;
        if (size > maximum) throw new Error("ファイルが大きすぎます");
        chunks.push(chunk);
      }
      return Buffer.concat(chunks);
    } finally { body?.destroy?.(); }
  }
  async function removeKeys(objects) {
    for (let i = 0; i < objects.length; i += 1000) {
      const result = await send(DeleteObjectsCommand, { Delete: { Objects: objects.slice(i, i + 1000), Quiet: true } });
      if (result.Errors?.length) throw new Error("一部のファイルを消せませんでした");
    }
  }
  async function purgePrefix(Prefix, exact = false) {
    // 版と削除の印を全ページ読み切ってから消す。消したVersionIdを次のページの目印にしない。
    for (let round = 0; round < 20; round++) {
      const objects = []; let KeyMarker, VersionIdMarker;
      do {
        const page = await send(ListObjectVersionsCommand, { Prefix, KeyMarker, VersionIdMarker, MaxKeys: 1000 });
        for (const item of [...(page.Versions ?? []), ...(page.DeleteMarkers ?? [])]) {
          if (item.Key && item.VersionId && (!exact || item.Key === Prefix)) objects.push({ Key: item.Key, VersionId: item.VersionId });
        }
        if (!page.IsTruncated) break;
        if (!page.NextKeyMarker || (page.NextKeyMarker === KeyMarker && page.NextVersionIdMarker === VersionIdMarker)) throw new Error("版の一覧が進みませんでした");
        KeyMarker = page.NextKeyMarker; VersionIdMarker = page.NextVersionIdMarker;
      } while (true);
      if (!objects.length) return;
      await removeKeys(objects);
    }
    throw new Error("ファイルの版を消しきれませんでした");
  }
  async function s3List(area, folder) {
    const Prefix = folder ? `${key(area, folder)}/` : `${area}/`;
    const entries = []; let ContinuationToken;
    do {
      const page = await send(ListObjectsV2Command, { Prefix, Delimiter: "/", ContinuationToken, MaxKeys: 1000 });
      for (const item of page.Contents ?? []) if (item.Key !== Prefix) entries.push({
        name: item.Key.slice(Prefix.length), id: item.Key, created_at: item.LastModified?.toISOString(), updated_at: item.LastModified?.toISOString(), size: item.Size,
      });
      for (const item of page.CommonPrefixes ?? []) entries.push({ name: item.Prefix.slice(Prefix.length, -1), id: null });
      if (!page.IsTruncated) break;
      if (!page.NextContinuationToken || page.NextContinuationToken === ContinuationToken) throw new Error("ファイル一覧が進みませんでした");
      ContinuationToken = page.NextContinuationToken;
    } while (true);
    return entries;
  }
  const storage = {
    from(area) {
      const api = {
        info: (path) => safe(async () => {
          const data = await head(key(area, path));
          if (data?.DeleteMarker) return null;
          if (data) return { size: data.ContentLength, contentType: data.ContentType };
          return (await old.read(area, "info", path)).data;
        }),
        download: (path) => safe(async () => {
          const Key = key(area, path), data = await head(Key);
          if (data?.DeleteMarker) return null;
          if (!data) return (await old.read(area, "download", path)).data;
          const body = await bytes(Key, 2 * 1024 * 1024, data.VersionId);
          return { text: async () => body.toString("utf8") };
        }),
        upload: (path, Body, { contentType, upsert = false } = {}) => safe(() => send(PutObjectCommand, {
          Key: key(area, path), Body, ContentType: contentType, ...(!upsert ? { IfNoneMatch: "*" } : {}),
        })),
        createSignedUrl: (path, seconds) => safe(async () => {
          const Key = key(area, path), data = await head(Key);
          if (data?.DeleteMarker) return null;
          if (!data) return (await old.read(area, "createSignedUrl", path, seconds)).data;
          const { Bucket, client } = connection();
          return { signedUrl: await sign(client, new GetObjectCommand({ Bucket, Key }), { expiresIn: seconds }) };
        }),
        createSignedUrls: (paths, seconds) => safe(async () => Promise.all(paths.map(async (path) => {
          const result = await api.createSignedUrl(path, seconds);
          if (result.error) throw result.error;
          return { path, signedUrl: result.data?.signedUrl ?? null };
        }))),
        list: (folder, { search = "", includeLegacy = true, forSweep = false } = {}) => safe(async () => {
          const legacyEntries = new Map((includeLegacy || forSweep ? await old.list(area, folder) : []).map((e) => [e.name, e]));
          const entries = new Map(includeLegacy ? legacyEntries : []);
          for (const entry of await s3List(area, folder)) {
            if (forSweep && entry.id !== null) {
              const info = await head(key(area, `${folder}/${entry.name}`));
              // 作成時刻の分からない写しは自動では消さない。移行完了後もこの保護は残る。
              entry.created_at = info?.Metadata?.["remori-created-at"] ?? legacyEntries.get(entry.name)?.created_at;
            }
            entries.set(entry.name, entry);
          }
          return [...entries.values()].filter((e) => e.name.includes(search));
        }),
        // 後片づけは削除の印だけ。本人の削除には下の purge / purgeFolder を使う。
        remove: (paths) => safe(() => removeKeys(paths.map((path) => ({ Key: key(area, path) })))),
        purge: (paths) => safe(async () => {
          await old.purge(area, paths);
          for (const path of paths) await purgePrefix(key(area, path), true);
        }),
        purgeFolder: (folder) => safe(async () => {
          await old.purgeFolder(area, folder);
          await purgePrefix(`${key(area, folder)}/`);
        }),
        createSignedUploadUrl: (path, { size, contentType }) => safe(async () => {
          const { Bucket, client } = connection();
          // 配布済み版はFormDataをPUTする。境界と包装の長さは端末が決めるため、ヘッダーを署名に固定しない。
          // 本体とは別の場所へ送り、登録時に上限・種類・実サイズを確認してから取り出す。
          const manifest = await api.upload(`${path}.upload.json`, JSON.stringify({ size, contentType }), { contentType: "application/json" });
          if (manifest.error) throw manifest.error;
          return { path, signedUrl: await sign(client, new PutObjectCommand({ Bucket, Key: key(area, `${path}.incoming`), Metadata: { "remori-created-at": new Date().toISOString() } }), { expiresIn: UPLOAD_SECONDS }) };
        }),
        finalizeUpload: (path, maximum) => safe(async () => {
          const [memoryId, fileName] = path.split("/");
          const erased = await head(`_erasure/${memoryId}~${fileName}.json`);
          if (erased && !erased.DeleteMarker) return null;
          const Key = key(area, path), final = await head(Key);
          if (final?.DeleteMarker) return null;
          if (final && !final.DeleteMarker) return { size: final.ContentLength, contentType: final.ContentType };
          const manifestKey = key(area, `${path}.upload.json`), manifestHead = await head(manifestKey);
          // 切り替え前に旧URLを受け取っていた送信も、登録まで進められる。
          if (!manifestHead || manifestHead.DeleteMarker) return (await old.read(area, "info", path)).data;
          const manifest = JSON.parse((await bytes(manifestKey, 4096, manifestHead.VersionId)).toString("utf8"));
          if (!Number.isSafeInteger(manifest.size) || manifest.size <= 0 || manifest.size > maximum) throw new Error("送信の記録が不正です");
          const incomingKey = key(area, `${path}.incoming`), incoming = await head(incomingKey);
          if (!incoming || incoming.DeleteMarker) return null;
          if (incoming.ContentLength > manifest.size + ENVELOPE_BYTES) {
            await purgePrefix(incomingKey, true);
            return { size: incoming.ContentLength, contentType: incoming.ContentType };
          }
          let body = await bytes(incomingKey, manifest.size + ENVELOPE_BYTES, incoming.VersionId);
          let contentType = incoming.ContentType;
          if (/^multipart\/form-data\s*;/i.test(contentType ?? "")) {
            const form = await new Response(body, { headers: { "Content-Type": contentType } }).formData();
            const files = [...form.values()].filter((value) => typeof value !== "string");
            if (files.length !== 1) throw new Error("送信の中身が不正です");
            contentType = files[0].type;
            body = Buffer.from(await files[0].arrayBuffer());
          }
          if (body.length !== manifest.size || body.length > maximum || contentType !== manifest.contentType) {
            await purgePrefix(incomingKey, true);
            throw new Error("送信の中身が記録と違います");
          }
          try { await send(PutObjectCommand, { Key, Body: body, ContentType: contentType, IfNoneMatch: "*" }); }
          catch (e) { if (!conflict(e)) throw e; }
          // 再送された一時ファイルも本体を上書きできない。包装に含まれる写真も版ごと消す。
          await purgePrefix(incomingKey, true);
          return (await api.info(path)).data;
        }),
      };
      return api;
    },
    // DBを消す前に依頼を耐久保存する。条件つきDELETEが負けた場合は旅が残るので係は消さない。
    markErasure: (memoryId, fileName) => safe(async () => {
      if (!/^[a-zA-Z0-9-]+$/.test(memoryId)) throw new Error("旅のIDが不正です");
      if (fileName !== undefined && !/^[a-zA-Z0-9-]+\.[a-z0-9]+$/.test(fileName)) throw new Error("ファイル名が不正です");
      try { await send(PutObjectCommand, { Key: `_erasure/${memoryId}${fileName ? `~${fileName}` : ""}.json`, Body: "{}", ContentType: "application/json", IfNoneMatch: "*" }); }
      catch (e) { if (!conflict(e)) throw e; }
    }),
    async eraseTrip(memoryId) {
      for (const area of ["media", "dishes"]) {
        const result = await storage.from(area).purgeFolder(memoryId);
        if (result.error) throw result.error;
      }
      const ledger = await storage.from("media").purge([`locks/uploads-${memoryId}-ledger.json`]);
      if (ledger.error) throw ledger.error;
    },
    async finishErasures(supabase) {
      // 通常のsweepとは別の、本人の削除依頼の再試行。遅れて届くPUTと削除途中の障害も回収する。
      let ContinuationToken;
      do {
        const page = await send(ListObjectsV2Command, { Prefix: "_erasure/", ContinuationToken, MaxKeys: 100 });
        for (const entry of page.Contents ?? []) {
          const match = /^_erasure\/([a-zA-Z0-9-]+)(?:~([a-zA-Z0-9-]+\.[a-z0-9]+))?\.json$/.exec(entry.Key);
          const memoryId = match?.[1], fileName = match?.[2];
          if (!memoryId) continue;
          if (fileName) {
            const path = `${memoryId}/${fileName}`;
            const result = await storage.from("media").purge([path, `${path}.incoming`, `${path}.upload.json`]);
            if (result.error) throw result.error;
            continue;
          }
          const { data, error } = await supabase.from("memories").select("id").eq("id", memoryId).maybeSingle();
          if (error) throw new Error("削除した旅を確かめられませんでした");
          if (!data) await storage.eraseTrip(memoryId);
        }
        if (!page.IsTruncated) break;
        if (!page.NextContinuationToken || page.NextContinuationToken === ContinuationToken) throw new Error("削除依頼の一覧が進みませんでした");
        ContinuationToken = page.NextContinuationToken;
      } while (true);
    },
  };
  return storage;
}
