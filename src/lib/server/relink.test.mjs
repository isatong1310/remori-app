import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SourceTextModule, SyntheticModule } from "node:vm";
import ts from "typescript";

// 実際の relink.ts を、鍵・通信なしで実行する。DB（memories・pages）と、ページの持ち主の判定（owners.ts）だけを差し替える。
async function load(mocks) {
  const source = await readFile(new URL("./relink.ts", import.meta.url), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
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

// memories：[{ id, page_id, owner_id, title }]、pages：{ id: position }
function fakeDb({ memories = [], pages = {}, raceOnMove = false } = {}) {
  const rows = memories.map((m) => ({ ...m }));
  const supabase = {
    from(table) {
      if (table === "pages") {
        return { select: () => ({ eq: (_c, id) => ({ maybeSingle: async () => ({ data: id in pages ? { position: pages[id] } : null, error: null }) }) }) };
      }
      assert.equal(table, "memories");
      return {
        select: () => ({ eq: (c, v) => ({ maybeSingle: async () => ({ data: rows.find((r) => r[c] === v) ?? null, error: null }) }) }),
        update: (values) => {
          const filters = [];
          const q = {
            eq(c, v) { filters.push([c, v]); return q; },
            async select() {
              if (raceOnMove) return { data: [], error: null };
              if (rows.some((r) => r.page_id === values.page_id)) return { data: null, error: { code: "23505" } };
              const hit = rows.filter((r) => filters.every(([c, v]) => r[c] === v));
              for (const r of hit) Object.assign(r, values);
              return { data: hit.map((r) => ({ id: r.id })), error: null };
            },
          };
          return q;
        },
      };
    },
  };
  return { rows, supabase };
}

function owners(access, calls = []) {
  return {
    // 配列なら、呼ばれるたびに順に返す（つないだあとの確かめ直しで、2回目の答えを変えるため）
    pageAccess: async (id) => (typeof access === "function" ? access(id) : Array.isArray(access) ? access.shift() : access),
    linkBook: async (book, userId, code) => { calls.push(["linkBook", book.id, userId, code]); return book.taken ? "taken" : "linked"; },
    attachLoosePage: async (id, userId) => { calls.push(["attach", id, userId]); return calls.taken ? "taken" : calls.full ? "full" : "attached"; },
  };
}

const TRIP = { id: "旅1", page_id: "oldPage01", owner_id: "本人", title: "川井キャンプ場の旅" };
const OWNED = { state: "owner", ownerId: "本人" };

async function relink({ db, access, calls }) {
  const { relinkTrip } = await load({ "server-only": {}, "./clients": { supabase: db.supabase }, "./owners": owners(access, calls) });
  return (from = "oldPage01", to = "newPage01") => relinkTrip("本人", from, to);
}

test("自分の本の空いたページへ移す。前のページは空になり、新しいページの番号を返す", async () => {
  const db = fakeDb({ memories: [TRIP], pages: { newPage01: 2 } });
  const run = await relink({ db, access: { state: "owner" } });
  assert.deepEqual(await run(), { state: "relinked", title: "川井キャンプ場の旅", position: 2 });
  assert.equal(db.rows[0].page_id, "newPage01");
});

test("まだだれのものでもない新しい本（コードなし）は、その場で自分の本にしてから移す", async () => {
  const calls = [];
  const db = fakeDb({ memories: [TRIP], pages: { newPage01: 1 } });
  const run = await relink({ db, calls, access: [{ state: "unlinked", book: { id: "新しい本", needs_code: false } }, OWNED] });
  assert.equal((await run()).state, "relinked");
  assert.deepEqual(calls, [["linkBook", "新しい本", "本人", null]]);
});

test("シールのコードが要る本・ほかの人の本・使い終わったページ・自分のではない旅は、移さない", async () => {
  const cases = [
    [{ memories: [TRIP] }, { state: "unlinked", book: { id: "b", needs_code: true } }, "needsCode"],
    [{ memories: [TRIP] }, { state: "otherOwner" }, "otherOwner"],
    [{ memories: [TRIP] }, { state: "missing" }, "pageMissing"],
    [{ memories: [TRIP, { id: "旅2", page_id: "newPage01", owner_id: "本人", title: "別の旅" }] }, { state: "owner" }, "pageUsed"],
    [{ memories: [{ ...TRIP, owner_id: "ほかの人" }] }, { state: "owner" }, "tripMissing"],
  ];
  for (const [dbOptions, access, expected] of cases) {
    const db = fakeDb(dbOptions);
    const run = await relink({ db, access });
    assert.equal((await run()).state, expected, expected);
    assert.equal(db.rows[0].page_id, "oldPage01", `${expected} では動かさない`);
  }
});

test("買い足しページは、空きのある本に加えてから移す。加えられなければ移さない", async () => {
  const calls = [];
  const db = fakeDb({ memories: [TRIP], pages: { newPage01: 4 } });
  const run = await relink({ db, calls, access: [{ state: "loosePage" }, OWNED] });
  assert.equal((await run()).state, "relinked");
  assert.deepEqual(calls, [["attach", "newPage01", "本人"]]);

  const full = Object.assign([], { full: true });
  const db2 = fakeDb({ memories: [TRIP] });
  const run2 = await relink({ db: db2, calls: full, access: { state: "loosePage" } });
  assert.equal((await run2()).state, "noRoom");
  assert.equal(db2.rows[0].page_id, "oldPage01");
});

test("同じページ・同時に2回押して先に動いていたときは、何もしない", async () => {
  const run = await relink({ db: fakeDb({ memories: [TRIP] }), access: { state: "owner" } });
  assert.equal((await run("oldPage01", "oldPage01")).state, "samePage");
  const raced = await relink({ db: fakeDb({ memories: [TRIP], raceOnMove: true }), access: { state: "owner" } });
  assert.equal((await raced()).state, "tripMissing");
});

test("つないでいる間に、ほかの人が先にそのページを自分の本にしたら、旅を移さない（10/18 Codexの見直し①）", async () => {
  // 買い足しページ：加えようとしたら、もうほかの人の本に入っていた
  const taken = Object.assign([], { taken: true });
  const db = fakeDb({ memories: [TRIP], pages: { newPage01: 3 } });
  const run = await relink({ db, calls: taken, access: [{ state: "loosePage" }, { state: "otherOwner" }] });
  assert.equal((await run()).state, "otherOwner");
  assert.equal(db.rows[0].page_id, "oldPage01");

  // まだだれのものでもない本：つないだあとに確かめ直したら、ほかの人の本だった
  const db2 = fakeDb({ memories: [TRIP], pages: { newPage01: 1 } });
  const run2 = await relink({ db: db2, access: [{ state: "unlinked", book: { id: "新しい本", needs_code: false } }, { state: "otherOwner" }] });
  assert.equal((await run2()).state, "otherOwner");
  assert.equal(db2.rows[0].page_id, "oldPage01");

  // 確かめ直しで持ち主が別の人になっていたら、同じく移さない
  const db3 = fakeDb({ memories: [TRIP], pages: { newPage01: 1 } });
  const run3 = await relink({ db: db3, access: [{ state: "loosePage" }, { state: "owner", ownerId: "ほかの人" }] });
  assert.equal((await run3()).state, "otherOwner");
  assert.equal(db3.rows[0].page_id, "oldPage01");
});
