import * as memoryLayers from "./cooking/memory-layers.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SourceTextModule, SyntheticModule } from "node:vm";
import ts from "typescript";
import { reflectionView } from "../reflection.ts";

// 実際のサーバー関数を、鍵・通信なしで実行する。認証とDBの境界だけを差し替える。
async function load(file, mocks) {
  mocks = { "./cooking/memory-layers": memoryLayers, ...mocks };
  const source = await readFile(new URL(file, import.meta.url), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const loaded = new SourceTextModule(output);
  await loaded.link((name) => {
    assert.ok(name in mocks, `想定外の依存: ${name}`);
    const values = mocks[name];
    return new SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    });
  });
  await loaded.evaluate();
  return loaded.namespace;
}

async function reader({ opened = true, user = { id: "本人" }, failed = false } = {}) {
  const queries = [];
  const supabase = { from(table) {
    const calls = [["from", table]];
    queries.push(calls);
    const result = { error: failed ? new Error("DB障害") : null, data: table === "owner_notes" ? null : [] };
    const query = {
      select(value) { calls.push(["select", value]); return query; },
      eq(key, value) { calls.push(["eq", key, value]); return query; },
      in(key, value) { calls.push(["in", key, value]); return query; },
      maybeSingle() { return Promise.resolve(result); },
      then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
    };
    return query;
  } };
  const loaded = await load("./reflection.ts", {
    "./cooking/hypothesis-note": { loadHypothesisNote: async ownerId => { const r = await supabase.from("owner_notes").select("note").eq("owner_id", ownerId).maybeSingle(); if (r.error) throw new Error("記憶ノートを読み込めませんでした"); return null; } },
    "server-only": {}, "./clients": { supabase }, "./auth": { currentUser: async () => user },
    "./remori": { openedFromRemori: async () => opened }, "../reflection": { reflectionView },
  });
  return { read: loaded.readOwnerReflection, queries };
}

test("REMORIから開いていない・ログインしていない場合はDBを読まない", async () => {
  for (const options of [{ opened: false }, { user: null }]) {
    const { read, queries } = await reader(options);
    assert.equal(await read(), null);
    assert.deepEqual(queries, []);
  }
});

test("両方の表を本人に絞り、カードからは confirmed_self だけを取り出す", async () => {
  const { read, queries } = await reader();
  assert.deepEqual(await read(), { tendencies: [], changes: [], trips: [] });
  assert.deepEqual(queries, [
    [["from", "owner_notes"], ["select", "note"], ["eq", "owner_id", "本人"]],
    [["from", "trip_cards"], ["select", "memory_id, confirmed_self:card->confirmed_self, memories!inner(title, start_date, owner_id, status)"], ["eq", "memories.owner_id", "本人"], ["in", "memories.status", ["simmering", "served"]]],
  ]);
});

test("DB障害をノートがまだない状態として扱わない", async () => {
  const { read } = await reader({ failed: true });
  await assert.rejects(read, /記憶ノートを読み込めませんでした/);
});

test("/home の閉じた入口は本棚・写真URL・ノート・クエリの読み込みより先に返す", async () => {
  const fail = () => { throw new Error("閉じた入口で個人データを読んだ"); };
  const HomeEntry = () => null;
  const page = await load("../../app/home/page.tsx", {
    "react/jsx-runtime": { jsx: (type, props) => ({ type, props }) },
    "@/lib/server/auth": { currentUser: fail },
    "@/lib/server/auth-proof": { indexPageId: fail },
    "@/lib/server/home": { homeBooks: fail },
    "./HomeApp": { HomeApp: () => null, HomeEntry },
    "@/lib/server/remori": { openedFromRemori: async () => false },
    "@/lib/server/reflection": { readOwnerReflection: fail },
  });
  const result = await page.default({ get searchParams() { return fail(); } });
  assert.equal(result.type, HomeEntry);
});
