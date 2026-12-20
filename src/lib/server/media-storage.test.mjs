import test from "node:test";
import assert from "node:assert/strict";
import { S3Client } from "@aws-sdk/client-s3";
import { createMediaStorage, UPLOAD_SECONDS } from "./media-storage.mjs";
import { fakeS3, uploadForm } from "./media-storage.fixture.mjs";

test("配布済みアプリのFormDataをS3で受け、本体だけを取り出す。再送は本体を書き換えない", async () => {
  const s3 = fakeS3(), media = s3.storage().from("media"), path = "trip/photo.jpg", body = Buffer.from([0xff, 0xd8, 0, 255, 13, 10]);
  assert.equal((await media.createSignedUploadUrl(path, { size: body.length, contentType: "image/jpeg" })).data.path, path);
  assert.equal(s3.signed[0].options.expiresIn, UPLOAD_SECONDS);
  await uploadForm(s3, path, body);
  assert.deepEqual((await media.finalizeUpload(path, 50 * 1024 * 1024)).data, { size: body.length, contentType: "image/jpeg" });
  assert.deepEqual(s3.current(`media/${path}`).Body, body);
  assert.equal(s3.versions.get(`media/${path}.incoming`).length, 0, "包装の旧版にも画像を残さない");
  await uploadForm(s3, path, Buffer.from("changed"));
  assert.equal((await media.finalizeUpload(path, 50 * 1024 * 1024)).error, null);
  assert.deepEqual(s3.current(`media/${path}`).Body, body);
});

test("本物のSDKの署名は端末未送信ヘッダーと空本文チェックサムを要求しない（通信なし）", async () => {
  const s3 = fakeS3();
  const signingClient = new S3Client({ region: "ap-northeast-1", credentials: { accessKeyId: "TEST", secretAccessKey: "test-only" }, requestChecksumCalculation: "WHEN_REQUIRED" });
  const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
  const storage = createMediaStorage({ bucket: "test-bucket", client: s3.client, sign: (_client, command, options) => getSignedUrl(signingClient, command, options) });
  const { data, error } = await storage.from("media").createSignedUploadUrl("trip/file.jpg", { size: 123, contentType: "image/jpeg" });
  assert.equal(error, null);
  const url = new URL(data.signedUrl);
  assert.equal(url.searchParams.get("X-Amz-SignedHeaders"), "host");
  assert.equal(url.searchParams.get("X-Amz-Expires"), "7200");
  assert.ok(![...url.searchParams.keys()].some((key) => /checksum/i.test(key)));
  signingClient.destroy();
});

test("未着・種類違い・サイズ違い・大きすぎる包装は登録せず、大きすぎるものはダウンロードしない", async () => {
  const s3 = fakeS3(), media = s3.storage().from("media");
  for (const [path, body, contentType] of [["trip/size.jpg", "ab", "image/jpeg"], ["trip/type.jpg", "abc", "image/png"]]) {
    await media.createSignedUploadUrl(path, { size: 3, contentType: "image/jpeg" });
    assert.equal((await media.finalizeUpload(path, 100)).data, null);
    await uploadForm(s3, path, body, contentType);
    assert.ok((await media.finalizeUpload(path, 100)).error);
    assert.equal(s3.current(`media/${path}`), undefined);
  }
  const path = "trip/large.jpg";
  await media.createSignedUploadUrl(path, { size: 3, contentType: "image/jpeg" });
  s3.put(`media/${path}.incoming`, "", "image/jpeg", { ContentLength: 1_000_000 });
  const result = await media.finalizeUpload(path, 100);
  assert.equal(result.data.size, 1_000_000);
  assert.ok(!s3.calls.some((c) => c.name === "GetObjectCommand" && c.input.Key === `media/${path}.incoming`));
});

test("S3にないものだけ旧Storageを読む。権限・通信障害と削除の印では戻らない", async () => {
  const s3 = fakeS3(); let reads = 0;
  const legacy = { from: () => ({ createSignedUrl: async (_path, seconds) => { reads++; return { data: { signedUrl: `legacy-${seconds}` }, error: null }; } }) };
  const media = s3.storage(legacy).from("media");
  assert.equal((await media.createSignedUrl("trip/old.jpg", 789)).data.signedUrl, "legacy-789");
  s3.put("media/trip/new.jpg");
  assert.match((await media.createSignedUrl("trip/new.jpg", 45)).data.signedUrl, /test-bucket/);
  assert.equal(s3.signed.at(-1).options.expiresIn, 45);
  await media.remove(["trip/new.jpg"]);
  assert.equal((await media.createSignedUrl("trip/new.jpg", 45)).data, null);
  for (const [status, name] of [[403, "AccessDenied"], [500, "InternalError"], [404, "NoSuchBucket"]]) {
    s3.fault.HeadObjectCommand = Object.assign(Error("https://example.invalid/?X-Amz-Signature=SECRET"), { name, $metadata: { httpStatusCode: status } });
    const { error } = await media.createSignedUrl("trip/old.jpg", 45);
    assert.ok(error);
    assert.doesNotMatch(error.message, /Signature|SECRET/);
  }
  assert.equal(reads, 1);
});

test("一覧と全版削除は全ページを処理する。隣の旅と前方一致する別ファイルは残す", async () => {
  const s3 = fakeS3({ pageSize: 2 }), media = s3.storage().from("media");
  for (let i = 0; i < 5; i++) { s3.put(`media/trip/${i}.jpg`, "old"); s3.put(`media/trip/${i}.jpg`, "new"); }
  s3.put("media/trip-neighbor/a.jpg");
  await media.remove(["trip/0.jpg"]);
  assert.equal((await media.list("trip")).data.length, 4);
  assert.equal((await media.purge(["trip/1.jpg"])).error, null);
  assert.equal(s3.versions.get("media/trip/1.jpg").length, 0);
  assert.equal((await media.purgeFolder("trip")).error, null);
  assert.ok([...s3.versions.entries()].filter(([key]) => key.startsWith("media/trip/")).every(([, rows]) => rows.length === 0));
  assert.ok(s3.current("media/trip-neighbor/a.jpg"));
  assert.ok(s3.calls.some((c) => c.input.VersionIdMarker));
});

test("通常の後片づけは版を残し、削除APIの一部失敗を成功と扱わない", async () => {
  const s3 = fakeS3(), media = s3.storage().from("media");
  s3.put("media/trip/a.jpg", "old"); s3.put("media/trip/a.jpg", "new");
  await media.remove(["trip/a.jpg"]);
  assert.equal(s3.versions.get("media/trip/a.jpg").length, 3);
  assert.equal(s3.current("media/trip/a.jpg").DeleteMarker, true);
  s3.fault.partialDelete = true;
  assert.ok((await media.purgeFolder("trip")).error);
});

test("本人の削除は旧コピーも消す。条件つきDELETEが負けた旅は残し、遅れて届いた版も再試行で消す", async () => {
  const s3 = fakeS3({ pageSize: 1 }), removed = [];
  const legacy = { from: (area) => ({ list: async () => ({ data: [] }), remove: async (paths) => { removed.push([area, paths]); return {}; } }) };
  const storage = s3.storage(legacy);
  await storage.markErasure("alive"); await storage.markErasure("gone");
  s3.put("media/alive/a.jpg"); s3.put("media/gone/a.jpg"); s3.put("dishes/gone/video.mp4");
  const db = { from: () => ({ select() { return this; }, eq(_column, id) { this.id = id; return this; }, async maybeSingle() { return { data: this.id === "alive" ? { id: "alive" } : null }; } }) };
  await storage.finishErasures(db);
  assert.ok(s3.current("media/alive/a.jpg")); assert.equal(s3.versions.get("media/gone/a.jpg").length, 0);
  s3.put("media/gone/late.jpg");
  await storage.finishErasures(db);
  assert.equal(s3.versions.get("media/gone/late.jpg").length, 0);
  assert.ok(removed.some(([, paths]) => paths.includes("locks/uploads-gone-ledger.json")));
});

test("設定漏れ・不正なパスは旧Storageへの書き込みに戻さず失敗する", async () => {
  let writes = 0;
  const storage = createMediaStorage({ bucket: "", legacy: { from: () => ({ upload: () => { writes++; } }) } });
  assert.ok((await storage.from("media").upload("trip/file", "body")).error);
  assert.ok((await fakeS3().storage().from("media").upload("../other", "body")).error);
  assert.equal(writes, 0);
});

test("移行日が新しくても古い試しの写真は後片づけで消さない。日時不明も保護する", async () => {
  const s3 = fakeS3();
  s3.put("media/trip/old.jpg"); s3.put("media/trip/unknown.jpg");
  const legacy = { from: () => ({ list: async () => ({ data: [{ id: "legacy", name: "old.jpg", created_at: "2026-10-02T00:00:00Z" }] }) }) };
  const media = s3.storage(legacy).from("media");
  await media.upload("trip/new.jpg", "new", { contentType: "image/jpeg" });
  const { data } = await media.list("trip", { includeLegacy: false, forSweep: true });
  const byName = Object.fromEntries(data.map((e) => [e.name, e]));
  assert.equal(byName["old.jpg"].created_at, "2026-10-02T00:00:00Z");
  assert.equal(byName["unknown.jpg"].created_at, undefined);
  assert.ok(Date.parse(byName["new.jpg"].created_at) > Date.parse("2026-10-18T00:00:00Z"));
});
