import { loader } from "../../../../scripts/sim-kizuki/runtime.mjs";
const questionSteps = await loader({})("src/lib/server/kizuki/steps.ts");
const insightAnchor = await loader({})("src/lib/server/kizuki/insight-anchor.ts");
import * as memoryLayers from "../cooking/memory-layers.ts";
import * as shelfBooks from "../shelf-books.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SourceTextModule, SyntheticModule } from "node:vm";
import ts from "typescript";

// 1028_05：実際の読み書き処理を動かし、AI・DB・鍵だけを差し替える。外部通信や費用は発生しない。
async function load(file, mocks) {
  mocks = { "./shelf-books": shelfBooks, ...mocks };
  mocks = { "./insight-anchor": insightAnchor, ...mocks };
  mocks = { "./steps": questionSteps, "@/lib/server/cooking/memory-note": { rebuildOwnerNote: async () => null }, "../cooking/hypothesis-note": { loadHypothesisNote: async () => null }, "../cooking/memory-layers": memoryLayers, "../book-summary": { relatedBookText: async () => "" }, "@/lib/server/book-summary": { readBookSummary: async () => null, ensureBookSummary: async () => false }, ...mocks };
  if (mocks["./shapes"]) mocks["./shapes"] = { HEAVY: /つら/, ...mocks["./shapes"] };
  const source = await readFile(new URL(file, import.meta.url), "utf8");
  const mod = new SourceTextModule(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  await mod.link(async (name) => {
    const values = name.startsWith("node:") ? await import(name) : mocks[name];
    assert.ok(values, `想定外の依存: ${name}`);
    return new SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    });
  });
  await mod.evaluate();
  return mod.namespace;
}

function database(tables = {}) {
  const queries = [];
  let serial = 0;
  const db = { tables, queries, fail: null, before: null, from(table) {
    const q = { table, filters: [], action: "read", one: false, head: false };
    const chain = {
      select(columns, options) { q.columns = columns; q.head = !!options?.head; return chain; },
      eq(key, value) { q.filters.push(row => key.includes("->>") ? row[key.split("->>")[0]]?.[key.split("->>")[1]] === value : row[key] === value); return chain; },
      in(key, values) { q.filters.push(row => values.includes(row[key])); return chain; },
      is(key, value) { q.filters.push(row => (row[key] ?? null) === value); return chain; },
      not(key, _operator, value) { q.filters.push(row => (key.split("->").reduce((v, part) => v?.[part], row) ?? null) !== value); return chain; },
      order() { return chain; }, limit() { return chain; },
      maybeSingle() { q.one = true; return chain; }, single() { q.one = true; return chain; },
      insert(value) { q.action = "insert"; q.value = value; return chain; },
      update(value) { q.action = "update"; q.value = value; return chain; },
      upsert(value) { q.action = "upsert"; q.value = value; return chain; },
      then(yes, no) { return (async () => {
        queries.push(q);
        await db.before?.(q);
        if (db.fail?.(q)) return { data: null, error: { message: "保存失敗" } };
        const rows = tables[table] ??= [];
        let matched = rows.filter(row => q.filters.every(filter => filter(row)));
        if (q.action === "insert") {
          if (q.value.id && rows.some(row => row.id === q.value.id)) return { data: null, error: { code: "23505" } };
          const row = structuredClone({ id: `row-${++serial}`, ...q.value });
          rows.push(row); matched = [row];
        } else if (q.action === "update") {
          for (const row of matched) Object.assign(row, structuredClone(q.value));
        } else if (q.action === "upsert") {
          const row = rows.find(row => row.talk_id === q.value.talk_id);
          if (row) Object.assign(row, structuredClone(q.value));
          else rows.push(structuredClone({ id: `row-${++serial}`, ...q.value }));
        }
        return { data: q.head ? null : structuredClone(q.one ? matched[0] ?? null : matched), count: matched.length, error: null };
      })().then(yes, no); },
    };
    return chain;
  } };
  return db;
}

const latest = { id: "trip-1", title: "海", boundAt: "2026-10-23", heavy: false, bookWords: [] };
const recordIds = await load("./record-id.ts", {});
const draft = { metaphor: "たとえ", meaning: "つまり", change: "", trips: ["海"], sides: ["景色", "人"], question: "どっち？", pairOrder: null };
async function insightHarness({ valid = true, reply, locked = false, lockError = false, limit = null, card = true, events = [latest], sharedDb } = {}) {
  const db = sharedDb ?? database({ kizuki_talks: [] });
  const calls = [], errors = [];
  const currentEvents = events.map(event => ({ ...event, cardReady: card }));
  let held = false;
  const mod = await load("./insight.ts", {
    "server-only": {}, "@anthropic-ai/sdk/helpers/zod": { zodOutputFormat: () => ({}) },
    "../clients": { supabase: db, MODELS: { chat: "mock" }, anthropic: { messages: { parse: async (...args) => { calls.push(args); return reply ? reply() : { parsed_output: draft }; } } } },
    "../usage": { logUsage: async () => {} }, "../limits": { aiLimitReached: async () => typeof limit === "function" ? limit(calls.length) : limit },
    "../locks": { acquireLock: async () => { if (lockError) throw Error("鍵を読めない"); if (locked || held) return null; held = true; return "token"; }, releaseLock: async () => { held = false; } },
    "../log": { logError: (...args) => errors.push(args) }, "../owners": { getSelfName: async () => null },
    "./shapes": { chooseShape: () => ({ key: "keep" }), materialLines: () => [] },
    "./insight-rules": { checkInsight: () => valid ? { ok: true, insight: draft } : { ok: false, reason: "使えない" }, INSIGHT_RULES: "", InsightDraft: {}, insightMaterial: () => "" },
    "./talk": { loadEvents: async () => currentEvents, loadCarried: async () => [], loadReactions: async () => new Map(), loadOverview: async () => ({}) },
    "./baseline": { loadBaseline: async () => null }, "./thread": { baselineLines: () => [] },
    "./record-id": recordIds,
    "./evidence": { evidenceMaterial: () => [] },
    "./feedback": { feedbackMaterial: () => "" },
  });
  return { ...mod, db, calls, errors, events: currentEvents };
}

test("いまのきみは、決まりに合わない出力のとき同じ確保の中で作り直しを1回だけ。ホームを開き直しても呼ばない。作れなかったことを残す", async () => {
  const h = await insightHarness({ valid: false });
  assert.equal(await h.makeInsight("owner"), false);
  assert.equal(await h.makeInsight("owner"), false);
  // 10/24 Claude：決まりが厳しいので、1028_05 の「1回だけ」を「1回の確保の中で最大2回」に（費用は旅1つに2回まで）
  assert.equal(h.calls.length, 2);
  assert.match(String(h.calls[1].messages?.[0]?.content ?? JSON.stringify(h.calls[1])), /前の案は使えなかった/);
  assert.deepEqual(await h.loadInsights("owner"), []);
  assert.ok(h.db.tables.kizuki_talks.some((r) => r.outcome?.failed === true), "作れなかったことを残す");
});

test("1028_05：AIの通信失敗・結果保存の失敗でも、同じ旅には再課金しない", async () => {
  for (const failed of ["ai", "save"]) {
    const h = await insightHarness({ reply: failed === "ai" ? () => { throw Error("通信切断"); } : undefined });
    if (failed === "save") h.db.fail = q => q.table === "kizuki_talks" && q.action === "update";
    await h.makeInsight("owner");
    h.db.fail = null;
    await h.makeInsight("owner");
    assert.equal(h.calls.length, 1, failed);
    assert.deepEqual(await h.loadInsights("owner"), []);
  }
});

test("1024_03：通信失敗と結果保存失敗を終了状態にし、古い成功があっても最新の失敗を返す", async () => {
  for (const failure of ["ai", "save", "failed-save"]) {
    const h = await insightHarness({ reply: failure === "ai" ? () => { throw Error("通信切断"); } : undefined });
    if (failure !== "ai") h.db.fail = q => q.action === "update" && (failure === "failed-save" || !!q.value.outcome?.insight);
    await h.makeInsight("owner");
    const claim = h.db.tables.kizuki_talks[0];
    if (failure === "failed-save") {
      assert.equal(claim.outcome, null);
      claim.created_at = new Date(Date.now() - 11 * 60_000).toISOString();
    } else assert.equal(claim.outcome.failed, true);
    h.db.fail = null;
    h.db.tables.kizuki_talks.unshift({ id: "old", owner_id: "owner", created_at: "2026-01-01T00:00:00Z", seed: { kind: "insight", aboutId: "old-trip" }, outcome: { insight: draft, offer: draft, choice: "keep" } });
    const self = await load("./self.ts", {
      "server-only": {}, "../clients": { supabase: h.db }, "./changes": { findChanges: () => [] },
      "./talk": { changesWithReactions: () => [], loadCarried: async () => [], loadEvents: async () => h.events, loadReactions: async () => new Map(), recordOf: x => x, talkStatus: async () => ({ state: "none" }) },
      "./insight": { loadInsightRows: h.loadInsightRows, loadInsights: h.loadInsights },
      "./baseline": { loadBaseline: async () => null }, "./thread": { buildThread: () => ({ trips: [] }) },
      "./comparison": { compareAnswer: () => null }, "./connections": { buildConnections: () => [] },
      "./shapes": { HEAVY: /つら/, containsBookWords: () => false },
    });
    const home = await self.kizukiHome("owner");
    assert.equal(home.insight.id, "old");
    assert.equal(home.insightFailed, true, failure);
    await h.makeInsight("owner");
    assert.equal(h.calls.length, 1, "読み直しても再課金しない");
    if (failure === "failed-save") {
      claim.created_at = new Date().toISOString();
      assert.equal((await self.kizukiHome("owner")).insightFailed, false, "新しい確保は待機中");
    }
  }
});

test("1024_03：作り直し前に回数・日額・分あたりの上限を確かめ、残り1回だけを使う", async () => {
  for (const reason of ["perTrip", "perDay", "perMinute"]) {
    const h = await insightHarness({ valid: false, limit: count => count >= 1 ? reason : null });
    assert.equal(await h.makeInsight("owner"), false);
    assert.equal(h.calls.length, 1, reason);
    assert.equal(h.db.tables.kizuki_talks[0].outcome.failed, true);
    await h.makeInsight("owner"); assert.equal(h.calls.length, 1);
  }
});

test("1028_05：成功済み・同時要求・上限到達・鍵取得失敗を安全に扱う", async () => {
  const h = await insightHarness();
  await Promise.all([h.makeInsight("owner"), h.makeInsight("owner")]);
  assert.equal(await h.makeInsight("owner"), true);
  assert.equal(h.calls.length, 1);
  assert.equal((await h.loadInsights("owner")).length, 1);
  assert.equal(h.calls[0][1]?.maxRetries, 0, "SDKの自動再送も止める");
  for (const options of [{ locked: true }, { limit: "perMinute" }, { lockError: true }]) {
    const stopped = await insightHarness(options);
    assert.equal(await stopped.makeInsight("owner"), false);
    assert.equal(stopped.calls.length, 0);
  }
});

test("1028_05：記録カードがまだできていない旅はAIの1回を消費しない", async () => {
  const h = await insightHarness({ card: false });
  assert.equal(await h.makeInsight("owner"), false);
  assert.equal(h.calls.length, 0);
  h.events[0].cardReady = true;
  assert.equal(await h.makeInsight("owner"), true);
  assert.equal(h.calls.length, 1);
});

test("1030_10：明示的な再確認は失敗行だけ。上限と同時要求を越えない", async () => {
  let failed = true;
  const h = await insightHarness({ reply: () => { if (failed) throw Error("通信切断"); return {parsed_output:draft}; }, limit: count => count >= 2 ? "perTrip" : null });
  assert.equal(await h.makeInsight("owner"), false);
  failed = false;
  assert.equal(await h.makeInsight("owner"), false, "ホームの読み直しでは再課金しない");
  const results = await Promise.all([h.makeInsight("owner", true), h.makeInsight("owner", true)]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(h.calls.length, 2);
  assert.equal(h.db.tables.kizuki_talks.length, 1);
  assert.equal(await h.makeInsight("owner", true), true, "完成済みの結果を再利用する");
  assert.equal(h.calls.length, 2);
  const capped = await insightHarness({valid:false, limit:count=>count>=2?"perTrip":null});
  await capped.makeInsight("owner");
  assert.equal(await capped.makeInsight("owner", true), false);
  assert.equal(capped.calls.length, 2);
});

test("1030_10：再確認でも進行中の行を奪わず、古い確保だけ回復できる", async () => {
  const h = await insightHarness();
  const id = recordIds.kizukiRecordId("insight", "owner", latest.id);
  h.db.tables.kizuki_talks.push({id,owner_id:"owner",seed:{kind:"insight",aboutId:latest.id},outcome:null,created_at:new Date().toISOString(),updated_at:new Date().toISOString()});
  assert.equal(await h.makeInsight("owner",true),false);
  assert.equal(h.calls.length,0);
  h.db.tables.kizuki_talks[0].updated_at=new Date(Date.now()-600_000).toISOString();
  assert.equal(await h.makeInsight("owner",true),true);
  assert.equal(h.calls.length,1);
});

const answers = { valued: "景色", role: "段取り役", unplanned: "立て直した", after: "名残おしい" };
async function baselineHarness(memories = [], sharedDb) {
  const db = sharedDb ?? database({ kizuki_talks: [], memories });
  let held = false;
  const mod = await load("./baseline.ts", {
    "server-only": {}, "../clients": { supabase: db },
    "./record-id": recordIds,
    "../locks": { acquireLock: async () => { if (held) return null; held = true; return "token"; }, releaseLock: async () => { held = false; } },
  });
  return { ...mod, db };
}

test("1028_05：旅の前の答えは同時送信しても1つで、最初の答えを上書きしない", async () => {
  const h = await baselineHarness();
  const results = await Promise.all([h.saveBaseline("owner", answers), h.saveBaseline("owner", { ...answers, valued: "人" })]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(h.db.tables.kizuki_talks.length, 1);
  assert.equal(await h.saveBaseline("owner", { ...answers, valued: "人" }), false);
  assert.deepEqual((await h.loadBaseline("owner")).answers, answers);
});

test("1028_05：旅を結んだ後に、旅の前の答えを新しく作らない。他人の旅は関係しない", async () => {
  for (const status of ["simmering", "served"]) {
    const h = await baselineHarness([{ owner_id: "owner", status }]);
    assert.equal(await h.saveBaseline("owner", answers), false);
    assert.equal(h.db.tables.kizuki_talks.length, 0);
  }
  const other = await baselineHarness([{ owner_id: "other", status: "served" }]);
  assert.equal(await other.saveBaseline("owner", answers), true);
});

test("1028_05：鍵が期限切れで重なっても、主キーでAIの実行と旅の前の答えを1回にする", async () => {
  const shared = database({ kizuki_talks: [] });
  const a = await insightHarness({ sharedDb: shared });
  const b = await insightHarness({ sharedDb: shared });
  await Promise.all([a.makeInsight("owner"), b.makeInsight("owner")]);
  assert.equal(a.calls.length + b.calls.length, 1);
  const c = await baselineHarness([], shared), d = await baselineHarness([], shared);
  const results = await Promise.all([c.saveBaseline("owner", answers), d.saveBaseline("owner", answers)]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(shared.tables.kizuki_talks.length, 2, "いまのきみと旅の前は別の記録");
});

test("1028_05：確保行を保存できなければAIは呼ばず、重い旅だけのときも呼ばない", async () => {
  const h = await insightHarness();
  h.db.fail = q => q.action === "insert";
  assert.equal(await h.makeInsight("owner"), false);
  assert.equal(h.calls.length, 0);
  const heavy = await insightHarness({ events: [{ ...latest, heavy: true }] });
  assert.equal(await heavy.makeInsight("owner"), false);
  assert.equal(heavy.calls.length, 0);
  assert.equal(await h.carryInsight("other", "missing", "keep"), false);
});

test("1028_05：1回だけの記録IDは、持ち主・旅・用途で分かれ、APIのUUID検査にも通る", async () => {
  const { z } = await import("zod");
  const ids = [recordIds.kizukiRecordId("baseline", "a"), recordIds.kizukiRecordId("baseline", "b"), recordIds.kizukiRecordId("insight", "a", "trip1"), recordIds.kizukiRecordId("insight", "a", "trip2")];
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids[2], recordIds.kizukiRecordId("insight", "a", "trip1"));
  for (const id of ids) assert.equal(z.uuid().safeParse(id).success, true);
});

test("1028_05：owner/statusは本人の本とREMORIだけ。動画・会話と、他人の旅や写真は返さない", async () => {
  let user = { id: "owner" };
  const currentUser = async () => user;
  const db = database({
    owners: [{ id: "owner", self_name: "本人", remori_name: "リモリ" }, { id: "other", self_name: "秘密の名前" }],
    books: [{ id: "book", owner_id: "owner", pages: [{ id: "page1", position: 1 }, { id: "mixed", position: 2 }] }, { id: "other-book", owner_id: "other", pages: [{ id: "other-page", position: 1 }] }],
    memories: [{ id: "trip", page_id: "page1", owner_id: "owner", title: "海", status: "served", chat: "秘密の会話", video: "秘密の動画" }, { id: "other-trip", page_id: "other-page", owner_id: "other", title: "秘密の旅" }, { id: "mixed-trip", page_id: "mixed", owner_id: "other", title: "不整合の秘密" }],
    media: [{ memory_id: "trip", kind: "photo", storage_path: "own-photo" }, { memory_id: "trip", kind: "video", storage_path: "秘密の動画" }, { memory_id: "other-trip", kind: "photo", storage_path: "秘密の写真" }],
    remoris: [{ id: "other-remori", owner_id: "other" }],
    kizuki_talks: [{ id: "private-insight", owner_id: "owner", seed: { kind: "insight" }, outcome: { insight: "秘密のいまのきみ" } }],
  });
  const owners = await load("../owners.ts", { "server-only": {}, "./clients": { supabase: db }, "./auth": { currentUser } });
  const home = await load("../home.ts", { "server-only": {}, "./auth-proof": { indexPageId: (_user, id) => `index-${id}` }, "./owners": owners, "./memories": { signedViewUrls: async paths => { assert.deepEqual(paths, ["own-photo"]); return new Map([["own-photo", "signed-photo"]]); } } });
  const route = await load("../../../app/api/owner/status/route.ts", {
    "@/lib/server/api": { jsonError: (status, error, errorCode) => Response.json({ error, errorCode }, { status }) },
    "@/lib/server/auth": { currentUser }, "@/lib/server/clients": { supabase: db }, "@/lib/server/home": home, "@/lib/server/owners": owners,
  });
  const response = await route.GET();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  const body = await response.json();
  assert.equal(body.bookCount, 1);
  assert.equal(body.hasRemori, false);
  assert.equal(body.hasInsight, true);
  assert(!JSON.stringify(body).includes("private-insight"));
  assert.equal(body.books[0].pages[0].photo, "signed-photo");
  assert.equal(body.books[0].pages[0].id, "index-page1");
  assert.equal(body.books[0].pages.length, 1, "他人の旅は空ページとしても目次に出さない");
  assert.doesNotMatch(JSON.stringify(body), /秘密|不整合|chat|video|other-/);
  user = null;
  const reads = db.queries.length;
  assert.equal((await route.GET()).status, 401);
  assert.equal(db.queries.length, reads, "認証前にDBを読まない");
});

test("1028_05：ホームはafterの生成を待たず返し、しるしがない要求にはデータを読まない", async () => {
  const callbacks = [];
  let opened = true, reads = 0;
  const h = await insightHarness({ lockError: true });
  const route = await load("../../../app/api/home/route.ts", {
    "@/lib/server/api": { jsonError: (status, error) => Response.json({ error }, { status }) },
    "@/lib/server/auth": { currentUser: async () => ({ id: "owner" }) },
    "@/lib/server/home": { homeBooks: async () => { reads++; return [{ pages: [{ status: "served" }] }]; } },
    "@/lib/server/owners": { getRemoriName: async () => null, getSelfName: async () => null },
    "@/lib/server/reflection": { readOwnerReflection: async () => null },
    "@/lib/server/remori": { openedFromRemori: async () => opened },
    "next/server": { after: fn => callbacks.push(fn) },
    "@/lib/server/kizuki/self": { kizukiHome: async () => ({ insight: null }) },
    "@/lib/server/kizuki/thread-photos": { threadPhotos: async (_owner, trips) => trips },
    "@/lib/server/kizuki/insight": h,
  });
  const response = await route.GET();
  assert.equal(response.status, 200);
  assert.equal(callbacks.length, 1);
  await callbacks[0]();
  assert.equal((await response.json()).bookCount, 1);
  assert.equal(h.errors.length, 1);
  opened = false;
  assert.equal((await route.GET()).status, 403);
  assert.equal(reads, 1);
});
