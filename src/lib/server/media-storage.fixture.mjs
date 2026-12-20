import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { createMediaStorage } from "./media-storage.mjs";

// S3の送信口を置き換える。版・削除の印・ページ送りを持ち、通信は一切行わない。
export function fakeS3({ pageSize = 1000 } = {}) {
  const versions = new Map(), calls = [], signed = [];
  let serial = 0;
  const fault = {};
  const put = (Key, Body = "file", ContentType = "image/jpeg", extra = {}) => {
    const item = { Key, Body: Buffer.from(Body), ContentType, ContentLength: Buffer.byteLength(Body), VersionId: String(++serial), LastModified: new Date(), ...extra };
    versions.set(Key, [item, ...(versions.get(Key) ?? [])]);
    return item;
  };
  const current = (key) => versions.get(key)?.[0];
  const absent = (marker) => Object.assign(new Error("absent"), { name: "NotFound", $metadata: { httpStatusCode: 404 }, $response: { headers: marker ? { "x-amz-delete-marker": "true" } : {} } });
  const client = { async send(command) {
    const name = command.constructor.name, input = command.input;
    calls.push({ name, input });
    assert.equal(input.Bucket, "test-bucket");
    if (fault[name]) throw fault[name];
    if (name === "HeadObjectCommand" || name === "GetObjectCommand") {
      const item = input.VersionId ? versions.get(input.Key)?.find((v) => v.VersionId === input.VersionId) : current(input.Key);
      if (!item || item.DeleteMarker) throw absent(item?.DeleteMarker);
      return name === "HeadObjectCommand" ? { ...item } : { ...item, Body: Readable.from([item.Body]) };
    }
    if (name === "PutObjectCommand") {
      if (input.IfNoneMatch === "*" && current(input.Key) && !current(input.Key).DeleteMarker) throw Object.assign(new Error("exists"), { $metadata: { httpStatusCode: 412 } });
      return put(input.Key, input.Body, input.ContentType, { Metadata: input.Metadata });
    }
    if (name === "DeleteObjectsCommand") {
      if (fault.partialDelete) return { Errors: [{ Key: input.Delete.Objects[0].Key, Code: "AccessDenied" }] };
      for (const { Key, VersionId } of input.Delete.Objects) {
        if (VersionId) versions.set(Key, (versions.get(Key) ?? []).filter((v) => v.VersionId !== VersionId));
        else put(Key, "", undefined, { DeleteMarker: true });
      }
      return {};
    }
    if (name === "ListObjectVersionsCommand") {
      const all = [...versions.values()].flat().filter((v) => v.Key.startsWith(input.Prefix)).sort((a, b) => a.Key.localeCompare(b.Key) || Number(b.VersionId) - Number(a.VersionId));
      const start = input.KeyMarker ? all.findIndex((v) => v.Key === input.KeyMarker && v.VersionId === input.VersionIdMarker) + 1 : 0;
      const items = all.slice(start, start + pageSize), last = items.at(-1);
      return { Versions: items.filter((v) => !v.DeleteMarker), DeleteMarkers: items.filter((v) => v.DeleteMarker), IsTruncated: start + items.length < all.length, NextKeyMarker: last?.Key, NextVersionIdMarker: last?.VersionId };
    }
    if (name === "ListObjectsV2Command") {
      const entries = new Map();
      for (const rows of versions.values()) {
        const item = rows[0];
        if (!item || item.DeleteMarker || !item.Key.startsWith(input.Prefix)) continue;
        const rest = item.Key.slice(input.Prefix.length);
        if (input.Delimiter && rest.includes("/")) { const Prefix = input.Prefix + rest.split("/")[0] + "/"; entries.set(Prefix, { Prefix }); }
        else entries.set(item.Key, { ...item, Size: item.ContentLength });
      }
      const all = [...entries.values()].sort((a, b) => (a.Key ?? a.Prefix).localeCompare(b.Key ?? b.Prefix));
      const start = Number(input.ContinuationToken ?? 0), end = start + Math.min(pageSize, input.MaxKeys);
      const items = all.slice(start, end);
      return { Contents: items.filter((v) => v.Key), CommonPrefixes: items.filter((v) => v.Prefix), IsTruncated: end < all.length, NextContinuationToken: String(end) };
    }
    assert.fail(`想定外のS3操作: ${name}`);
  } };
  const storage = (legacy) => createMediaStorage({ bucket: "test-bucket", client, legacy, sign: async (_client, command, options) => {
    signed.push({ command, options });
    return `https://test-bucket.invalid/${command.input.Key}?test-signature`;
  } });
  return { client, storage, put, current, versions, calls, signed, fault };
}

export async function uploadForm(s3, path, bytes, contentType = "image/jpeg") {
  const form = new FormData();
  form.append("cacheControl", "3600");
  form.append("", new Blob([bytes], { type: contentType }), "photo.jpg");
  const request = new Request("https://test.invalid", { method: "PUT", body: form });
  s3.put(`media/${path}.incoming`, Buffer.from(await request.arrayBuffer()), request.headers.get("Content-Type"), { Metadata: { "remori-created-at": new Date().toISOString() } });
}
