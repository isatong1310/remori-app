// 後片づけ（sweep.mjs）を、通信なしで確かめる。実行：node --test video/sweep.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createSweep } from "./sweep.mjs";

const T = Date.parse("2026-10-20T12:00:00+09:00");
const ago = (ms) => new Date(T - ms).toISOString();
const HOUR = 60 * 60 * 1000;
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"; // ある旅
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"; // 消された旅
const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // 消された旅（10/18より前の残り）

test('失敗後の再注文と素材・回答の使用済みの印を後片づけで消さない', async () => {
  const db = fakeDb({ memories: [{ id: A, status: 'simmering' }], simmering: [{ id: A, updated_at: ago(2 * HOUR), recipes: { memory_id: A }, render_jobs: [{ id: 'failed' }, { id: 'retry' }] }], files: [
    { bucket: 'media', path: `${A}/revisit-used-answer.json`, created_at: ago(30 * HOUR) },
    { bucket: 'media', path: `${A}/photo.jpg`, created_at: ago(30 * HOUR) },
    { bucket: 'dishes', path: `${A}/retry-1.mp4`, created_at: ago(HOUR) },
  ] });
  const result = await createSweep({ supabase: db.supabase, storage: db.supabase.storage, log: () => {}, now: () => T }).run();
  assert.equal(result.reordered, 0);
  assert.deepEqual(db.inserted, []);
  assert.deepEqual(db.removed, []);
});

function fakeDb({ files, memories, media = [], simmering = [], jobs = [] }) {
  const lockFiles = new Map();
  const removed = [];
  const inserted = [];
  const updated = [];
  const storage = {
    from: (bucket) => ({
      async list(folder) {
        const prefix = folder ? `${folder}/` : "";
        // 鍵のファイル（後片づけ自身の鍵）も、作った時刻つきで一覧に出す
        const locks = [...lockFiles.entries()].map(([path, v]) => ({ bucket, path, created_at: v.created_at }));
        const mine = [...files, ...(bucket === "media" ? locks : [])].filter((f) => f.bucket === bucket && f.path.startsWith(prefix));
        if (!folder) {
          const names = [...new Set(mine.map((f) => f.path.split("/")[0]))];
          return { data: names.map((name) => ({ name, id: null })), error: null };
        }
        return { data: mine.filter((f) => f.path.split("/").length === 2).map((f) => ({ name: f.path.split("/")[1], id: "x", created_at: f.created_at, updated_at: f.created_at })), error: null };
      },
      async remove(paths) {
        for (const p of paths) {
          if (lockFiles.has(p)) { lockFiles.delete(p); continue; }
          removed.push(`${bucket}/${p}`);
        }
        return { error: null };
      },
      // 後片づけの鍵（locks/sweep.json）
      async upload(path, body) {
        const text = await body.text();
        if (lockFiles.has(path)) return { error: { statusCode: "409", message: "The resource already exists" } };
        lockFiles.set(path, { text, created_at: new Date().toISOString() });
        return { error: null };
      },
      async download(path) { return lockFiles.has(path) ? { data: { text: async () => lockFiles.get(path).text } } : { data: null, error: { statusCode: "404", message: "Object not found" } }; },
    }),
  };
  const from = (table) => {
    const q = {
      _f: [],
      select() { return q; },
      in(_c, ids) { q._in = ids; return q; },
      eq(c, v) { q._f.push([c, v]); return q; },
      lt() { return q; },
      insert(row) { inserted.push([table, row]); return Promise.resolve({ error: null }); },
      update(row) { updated.push([table, row]); q._update = row; return q; },
      then(yes, no) {
        let data = [];
        const rows = memories.map((m) => (typeof m === "string" ? { id: m, status: "served" } : m));
        if (table === "memories" && q._update) data = q._f.some(([c, v]) => c === "updated_at" && v === "古い時刻") ? [] : [{ id: "x" }];
        else if (table === "memories" && q._in) data = rows.filter((m) => q._in.includes(m.id));
        else if (table === "memories") data = simmering;
        else if (table === "media") data = media.filter((m) => q._f.every(([c, v]) => m[c] === v));
        else if (table === "render_jobs") data = jobs.filter((j) => q._f.every(([c, v]) => j[c] === v));
        return Promise.resolve({ data, error: null }).then(yes, no);
      },
    };
    return q;
  };
  return { supabase: { storage, from }, removed, inserted, updated };
}

const D = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"; // 写真を選んでいる旅

test("消された旅のフォルダだけを消す（10/18より前の残りは、社長に聞くまで残す）。ある旅のファイルと、使っているかもしれない鍵は消さない", async () => {
  const db = fakeDb({
    memories: [{ id: A, status: "cooking" }, { id: D, status: "collecting" }],
    jobs: [{ memory_id: A, output_path: `${A}/job-1.mp4` }],
    media: [{ memory_id: A, storage_path: `${A}/kept.jpg` }],
    files: [
      { bucket: "media", path: `${A}/kept.jpg`, created_at: ago(5 * HOUR) },
      { bucket: "media", path: `${A}/_prep.json`, created_at: ago(5 * HOUR) },
      { bucket: "media", path: `${A}/leftover-old.jpg`, created_at: ago(4 * HOUR) },
      { bucket: "media", path: `${A}/leftover-new.jpg`, created_at: ago(1 * HOUR) },
      { bucket: "media", path: `${B}/photo.jpg`, created_at: ago(1 * HOUR) },
      { bucket: "dishes", path: `${B}/video.mp4`, created_at: ago(1 * HOUR) },
      { bucket: "media", path: `${C}/photo.jpg`, created_at: "2026-10-02T10:00:00Z" },
      { bucket: "media", path: "locks/chat-x.json", created_at: ago(30 * HOUR) },
      { bucket: "media", path: "locks/chat-y.json", created_at: ago(1 * HOUR) },
      { bucket: "media", path: "locks/chat-x.g000000001.json", created_at: ago(30 * HOUR) },
      { bucket: "media", path: "locks/chat-x.g000000001.done", created_at: ago(30 * HOUR) },
      { bucket: "media", path: "locks/chat-x.g000000002.json", created_at: ago(30 * HOUR) },
      { bucket: "media", path: `locks/uploads-${A}-ledger.json`, created_at: ago(30 * HOUR) },
      { bucket: "dishes", path: "_lambda-check/x.mp4", created_at: ago(30 * HOUR) },
      { bucket: "media", path: `${D}/leftover-old.jpg`, created_at: ago(5 * HOUR) },
      { bucket: "dishes", path: `${A}/job-1.mp4`, created_at: ago(5 * HOUR) },
      { bucket: "dishes", path: `${A}/job-0.mp4`, created_at: ago(5 * HOUR) },
      { bucket: "dishes", path: `${A}/job-2.mp4`, created_at: ago(0.5 * HOUR) },
    ],
  });
  const result = await createSweep({ supabase: db.supabase, storage: db.supabase.storage, log: () => {}, now: () => T }).run();
  // 鍵は古い番号だけ（いちばん大きい番号は残す）。写真の追加の記録（ledger）は消さない
  assert.deepEqual(db.removed.sort(), [`dishes/${B}/video.mp4`, `media/${B}/photo.jpg`, "media/locks/chat-x.g000000001.done", "media/locks/chat-x.g000000001.json"].sort());
  assert.deepEqual(result, { orphanFiles: 2, expiredUploads: 0, reordered: 0, oldLocks: 2 });
});

test("結ぶに進んで10分たっても注文がない旅：構成があれば注文を作り直し、なければ話すに戻す", async () => {
  const db = fakeDb({
    memories: [],
    files: [],
    simmering: [
      { id: "with-recipe", updated_at: "読んだ時刻", render_jobs: [], recipes: { memory_id: "with-recipe" } },
      { id: "no-recipe", updated_at: "読んだ時刻", render_jobs: [], recipes: null },
      { id: "has-job", updated_at: "読んだ時刻", render_jobs: [{ id: "j" }], recipes: { memory_id: "has-job" } },
      // ほかの後片づけが先に注文した（旅の行がもう変わっている）
      { id: "raced", updated_at: "古い時刻", render_jobs: [], recipes: { memory_id: "raced" } },
    ],
  });
  const result = await createSweep({ supabase: db.supabase, storage: db.supabase.storage, log: () => {}, now: () => T }).run();
  assert.equal(result.reordered, 2);
  assert.deepEqual(db.inserted, [["render_jobs", { memory_id: "with-recipe" }]]);
  assert.equal(db.updated.filter(([, row]) => row.status === "cooking").length, 1);
});

test("数えるだけ（dryRun）のときは、何も消さず・作らない", async () => {
  const db = fakeDb({
    memories: [],
    files: [{ bucket: "media", path: `${B}/photo.jpg`, created_at: ago(HOUR) }],
    simmering: [{ id: "with-recipe", render_jobs: [], recipes: { memory_id: "with-recipe" } }],
  });
  const result = await createSweep({ supabase: db.supabase, storage: db.supabase.storage, log: () => {}, dryRun: true, now: () => T }).run();
  assert.equal(result.orphanFiles, 1);
  assert.equal(result.reordered, 1);
  assert.deepEqual(db.removed, []);
  assert.deepEqual(db.inserted, []);
});

test("後片づけは同時に1つだけ。ほかが動いていたら何もしない", async () => {
  const db = fakeDb({ memories: [], files: [{ bucket: "media", path: `${B}/photo.jpg`, created_at: ago(HOUR) }] });
  const first = createSweep({ supabase: db.supabase, storage: db.supabase.storage, log: () => {}, now: () => T });
  await db.supabase.storage.from("media").upload("locks/sweep.g000000001.json", new Blob([JSON.stringify({ at: Date.now(), staleMs: 900000 })]));
  assert.equal(await first.run(), null);
  assert.deepEqual(db.removed, []);
});

test("放置した包装は3時間後に登録と同じ鍵で消す。本体・写真メモ・新しい送信は残す", async () => {
  const name = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.jpg";
  const db = fakeDb({ memories: [A], files: [
    { bucket: "media", path: `${A}/${name}.incoming`, created_at: ago(4 * HOUR) },
    { bucket: "media", path: `${A}/${name}.upload.json`, created_at: ago(4 * HOUR) },
    { bucket: "media", path: `${A}/${name}`, created_at: ago(4 * HOUR) },
    { bucket: "media", path: `${A}/_prep.json`, created_at: ago(4 * HOUR) },
    { bucket: "media", path: `${A}/ffffffff-ffff-4fff-8fff-ffffffffffff.jpg.incoming`, created_at: ago(HOUR) },
  ] });
  const run = () => createSweep({ supabase: db.supabase, storage: db.supabase.storage, log: () => {}, now: () => T }).run();
  const { createStorageLock } = await import("./storage-lock.mjs");
  const locks = createStorageLock(db.supabase);
  const held = await locks.acquire(`media-${A}`, 310_000);
  assert.equal((await run()).expiredUploads, 0, "写真の登録中は消さない");
  await locks.release(`media-${A}`, held);
  assert.equal((await run()).expiredUploads, 2);
  assert.deepEqual(db.removed.sort(), [`media/${A}/${name}.incoming`, `media/${A}/${name}.upload.json`].sort());
});

test('1102_04：確認待ちは回収せず、確認済みは同じ注文番号で復旧する', async () => {
  for(const array of [false,true]) {
    const recipe = state => {const r={memory_id:A,plan:{word_review:{state}}};return array?[r]:r;};
    const db=fakeDb({files:[],memories:[],simmering:[{id:A,updated_at:ago(HOUR),render_jobs:[],recipes:recipe('pending')},{id:B,updated_at:ago(HOUR),render_jobs:[],recipes:recipe('confirmed')}]});
    const result=await createSweep({supabase:db.supabase,storage:db.supabase.storage,log:()=>{},now:()=>T}).run();
    assert.equal(result.reordered,1);assert.equal(db.inserted.length,1);
    const {reviewedRenderId}=await import('../src/lib/server/render-order.mjs');
    assert.equal(db.inserted[0][1].id,reviewedRenderId(B));
  }
});
