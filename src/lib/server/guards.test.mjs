import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SourceTextModule, SyntheticModule } from "node:vm";
import ts from "typescript";
import { z } from "zod";

// 10/18 Codexの見直しで足した安全弁（鍵・AIの上限・ログ・写真の準備の待ち方）を、鍵・通信なしで確かめる。
async function load(path, mocks) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = new SourceTextModule(output);
  await loaded.link((name) => {
    if (name === "./storage" && !(name in mocks)) mocks[name] = { mediaStorage: mocks["./clients"].supabase.storage };
    assert.ok(name in mocks, `想定外の依存: ${name}`);
    const values = mocks[name];
    return new SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    });
  });
  await loaded.evaluate();
  return loaded.namespace;
}

// Storage：同じ名前は2つ作れない（409）。一覧には作った時刻が出る
function fakeStorage(files = new Map()) {
  return {
    files,
    storage: {
      from: () => ({
        async upload(path, body) {
          // 本物のStorageと同じく「あるかを見て作る」を一度に行う（中身を読むのは先に済ませる）
          const text = await body.text();
          if (files.has(path)) return { error: { statusCode: "409", message: "The resource already exists" } };
          files.set(path, { text, created_at: new Date().toISOString() });
          return { error: null };
        },
        async list(folder, { search = "" } = {}) {
          const data = [...files.entries()]
            .filter(([p]) => p.startsWith(`${folder}/${search}`))
            .map(([p, v]) => ({ name: p.slice(folder.length + 1), id: "x", created_at: v.created_at }));
          return { data, error: null };
        },
        async remove(paths) {
          for (const p of paths) files.delete(p);
          return { error: null };
        },
      }),
    },
  };
}

test("鍵：1人目だけが取れ、外すと次の人が取れる（次の番号）。古い持ち番は取り直せる。同時に取れるのは1人だけ", async () => {
  const db = fakeStorage();
  const { acquireLock, releaseLock } = await load("./locks.ts", { "server-only": {}, "./clients": { supabase: db } });
  const first = await acquireLock("chat-a", 60_000);
  assert.ok(first);
  assert.equal(await acquireLock("chat-a", 60_000), null);
  assert.ok(await acquireLock("chat-b", 60_000), "ほかの旅の鍵は別");
  await releaseLock("chat-a", first);
  const second = await acquireLock("chat-a", 60_000);
  assert.ok(second);
  assert.equal(JSON.parse(second).generation, 2);
  // 止まった関数の持ち番（10分前）は古いので、次の番号で取り直せる
  db.files.set("locks/prep-x.g000000004.json", { text: "{}", created_at: new Date(Date.now() - 10 * 60_000).toISOString() });
  const taken = await acquireLock("prep-x", 60_000);
  assert.equal(JSON.parse(taken).generation, 5);
  // 同時に5人が取ろうとしても、取れるのは1人
  db.files.set("locks/chat-z.g000000001.json", { text: "{}", created_at: new Date(Date.now() - 10 * 60_000).toISOString() });
  const got = await Promise.all([1, 2, 3, 4, 5].map(() => acquireLock("chat-z", 60_000)));
  assert.equal(got.filter(Boolean).length, 1);
  // 名前が前の方で同じでも、ほかの鍵（chat-a と chat-ab）は混ざらない
  assert.ok(await acquireLock("chat-ab", 60_000));
});

test("ログ：署名付きURLの鍵やトークンを出さず、種類・状態・短い文だけにする", async () => {
  const { safeErrorText } = await load("./log.ts", { "server-only": {} });
  const text = safeErrorText(Object.assign(new Error("fetch https://x.supabase.co/storage/v1/object/sign/media/a.jpg?token=SECRET123 failed apikey=KEY9"), { status: 400 }));
  assert.ok(!text.includes("SECRET123") && !text.includes("KEY9"), text);
  assert.ok(text.includes("https://x.supabase.co/storage/v1/object/sign/media/a.jpg?…"), text);
  assert.ok(text.startsWith("Error 400"), text);
  assert.ok(safeErrorText("x".repeat(1000)).length <= 300);
});

function usageDb({ minute = 0, day = [], trip = 0, oldTrip = 0 }) {
  return {
    from: () => {
      const filters = [];
      const q = {
        select: (_c, opts) => { q.head = opts?.head; return q; },
        eq: (c, v) => { filters.push([c, v]); return q; },
        gte: () => { q.recent = true; return q; },
        then: (yes, no) => {
          const byMemory = filters.some(([c]) => c === "memory_id");
          const result = byMemory ? { count: trip + (q.recent ? 0 : oldTrip), error: null } : q.head ? { count: minute, error: null } : { data: day, error: null };
          return Promise.resolve(result).then(yes, no);
        },
      };
      return q;
    },
  };
}

test("AIの上限：1分の回数・1日の費用・1つの旅の回数のどれかに届いたら止める。ふつうの使い方では止めない", async () => {
  const check = async (state, kind = "chat") => {
    const { aiLimitReached } = await load("./limits.ts", { "server-only": {}, "./clients": { supabase: usageDb(state) } });
    return aiLimitReached("owner", "trip", kind);
  };
  assert.equal(await check({ minute: 3, day: [{ cost_usd: 0.2 }], trip: 11 }), null, "実測のいちばん多い日");
  assert.equal(await check({ minute: 10 }), "perMinute");
  assert.equal(await check({ day: [{ cost_usd: 2.5 }, { cost_usd: 0.6 }] }), "perDay");
  assert.equal(await check({ trip: 40 }), "perTrip");
  assert.equal(await check({ trip: 5 }, "prep"), "perTrip");
  assert.equal(await check({ trip: 4 }, "prep"), null);
  assert.equal(await check({ trip: 0 }, "insight"), null);
  assert.equal(await check({ trip: 1 }, "insight"), null, "1回目が決まりに合わなければ、同じ確保の中で作り直しを1回");
  assert.equal(await check({ trip: 2 }, "insight"), "perTrip");
  assert.equal(await check({ oldTrip: 2 }, "insight"), "perTrip", "以前の実装の利用記録も24時間で戻さない");
  assert.equal(await check({ oldTrip: 40 }, "chat"), null, "会話の上限は従来どおり翌日に戻る");
});

async function prepRoute({ prepDoneAfter = Infinity, lock = true, limit = null, fail = false }) {
  let loads = 0, runs = 0, released = 0;
  const route = await load("../../app/api/p/[pageId]/prep/route.ts", {
    zod: { z },
    "@/lib/server/api": {
      parseBody: async () => ({ success: true, data: {} }),
      requireMemory: async () => ({ id: "trip", owner_id: "owner", status: "cooking" }),
      jsonError: (status, error) => Response.json({ error }, { status }),
    },
    "@/lib/server/cooking/prep": {
      loadPrep: async () => (++loads > prepDoneAfter ? {} : null),
      runPrep: async () => { runs++; if (fail) throw new Error("boom ?token=abc"); },
    },
    "@/lib/server/locks": { acquireLock: async () => lock, releaseLock: async () => { released++; } },
    "@/lib/server/limits": { aiLimitReached: async () => limit, AI_LIMIT_MESSAGES: { perDay: "今日の分の上限" } },
    "@/lib/server/log": { logError: () => {} },
  });
  const response = await route.POST(new Request("https://example.invalid", { method: "POST" }), { params: Promise.resolve({ pageId: "p" }) });
  return { status: response.status, runs: () => runs, released: () => released };
}

test("写真の準備：ほかの準備が動いていたら、AIを呼び直さずに終わるのを待って返す（AWSの60秒で切れたあとのやり直し）", async () => {
  const waited = await prepRoute({ lock: false, prepDoneAfter: 2 });
  assert.equal(waited.status, 200);
  assert.equal(waited.runs(), 0);
  assert.equal(waited.released(), 0, "自分のではない鍵は外さない");

  const ran = await prepRoute({});
  assert.equal(ran.status, 200);
  assert.equal(ran.runs(), 1);
  assert.equal(ran.released(), 1);

  const limited = await prepRoute({ limit: "perDay" });
  assert.equal(limited.status, 429);
  assert.equal(limited.runs(), 0);
  assert.equal(limited.released(), 1);

  const failed = await prepRoute({ fail: true });
  assert.equal(failed.status, 502);
  assert.equal(failed.released(), 1, "失敗しても鍵は外す（次にやり直せる）");
});

test("地名の検索：同時に呼ばれても、Nominatimへは1.1秒あけて1回ずつ。同じ問い合わせは覚えておく", async () => {
  let held = null;
  const locks = {
    acquireLock: async () => (held ? null : (held = crypto.randomUUID())),
    releaseLock: async (_name, token) => { if (held === token) held = null; },
  };
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { calls.push([String(url), Date.now()]); return Response.json([{ display_name: "鎌倉", lat: "35", lon: "139" }]); };
  try {
    const { nominatim } = await load("./nominatim.ts", { "server-only": {}, "./locks": locks });
    const a = new URL("https://nominatim.openstreetmap.org/search?q=a");
    const b = new URL("https://nominatim.openstreetmap.org/search?q=b");
    await Promise.all([nominatim(a), nominatim(b)]);
    assert.equal(calls.length, 2);
    assert.ok(Math.abs(calls[1][1] - calls[0][1]) >= 1050, `間隔 ${calls[1][1] - calls[0][1]}ms`);
    await nominatim(a);
    assert.equal(calls.length, 2, "同じ問い合わせはもう一度呼ばない");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("鍵：取るまでの返事が遅れたときは、取らなかったことにして返す（その間にほかの人が取り直しているかもしれない）", async () => {
  const db = fakeStorage();
  const slow = { storage: { from: () => {
    const real = db.storage.from();
    return { ...real, async upload(path, body) { const r = await real.upload(path, body); if (path.endsWith(".json")) await new Promise((resolve) => setTimeout(resolve, 80)); return r; } };
  } } };
  const { acquireLock } = await load("./locks.ts", { "server-only": {}, "./clients": { supabase: slow } });
  assert.equal(await acquireLock("slow", 100), null);
  assert.ok(db.files.has("locks/slow.g000000001.done"), "作った持ち番は外しておく");
});

test('完成動画の再生URLを取得できないとき、制作中と誤認させず読み直せる失敗にする', async () => {
  const failure = { message: 'storage unavailable' };
  const query = { select(){return this;}, eq(){return this;}, order(){return this;}, limit(){return this;}, async maybeSingle(){return {data:{status:'done',output_path:'trip/done.mp4'},error:null};} };
  let fail = true;
  const memories = await load('./memories.ts', {
    './remori': { remoriOpenSeconds: async () => 1800 },
    'server-only': {}, './clients': {supabase:{from:()=>query,storage:{from:()=>({createSignedUrl:async()=>fail?{data:null,error:failure}:{data:{signedUrl:'https://example.invalid/video'},error:null}})}}},
  });
  await assert.rejects(memories.latestVideo('trip'), error=>error===failure);
  fail=false;
  assert.deepEqual(await memories.latestVideo('trip'),{status:'done',url:'https://example.invalid/video',progress:1,startedAt:null});
});
