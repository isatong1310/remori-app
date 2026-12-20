import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SourceTextModule, SyntheticModule } from "node:vm";
import ts from "typescript";
import { fakeS3 } from "./media-storage.fixture.mjs";

// 実際の account.ts を、鍵・通信なしで実行する。DBとファイル置き場（Storage）だけを差し替える。
async function load(mocks) {
  const source = await readFile(new URL("./account.ts", import.meta.url), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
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

// 呼ばれた順に記録する、にせのDB。files は { "media/trip1": ["a.jpg", ...] }。
function fakeSupabase({ memories = [], files = {}, failOn = null, authStatus = null, stickyFiles = false } = {}) {
  const log = [];
  const store = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, [...v]]));
  const result = (op) => (failOn === op ? { error: new Error(`${op} に失敗`) } : { error: null });
  const supabase = {
    from(table) {
      const builder = (op, extra = {}) => ({
        eq(column, value) {
          log.push([op, table, column, value, extra]);
          if (op === "select") return Promise.resolve({ data: memories.map((id) => ({ id })), ...result(`select ${table}`) });
          return Promise.resolve(result(`${op} ${table}`));
        },
      });
      return {
        select: () => builder("select"),
        delete: () => builder("delete"),
        update: (values) => builder("update", values),
      };
    },
    storage: {
      from(bucket) {
        return {
          async list(folder) {
            log.push(["list", `${bucket}/${folder}`]);
            return { data: (store[`${bucket}/${folder}`] ?? []).map((name) => ({ id: `id-${name}`, name })), ...result(`list ${bucket}`) };
          },
          async remove(paths) {
            log.push(["remove", bucket, paths]);
            const r = result(`remove ${bucket}`);
            if (!r.error && !stickyFiles) for (const p of paths) {
              const folder = `${bucket}/${p.split("/")[0]}`;
              if (store[folder]) store[folder] = store[folder].filter((n) => `${p.split("/")[0]}/${n}` !== p);
            }
            return r;
          },
        };
      },
    },
    auth: { admin: { async deleteUser(id) { log.push(["deleteUser", id]); return { error: authStatus ? Object.assign(new Error("auth"), { status: authStatus }) : null }; } } },
  };
  return { supabase, log, store };
}

async function run(options) {
  const fake = fakeSupabase(options);
  const s3 = fakeS3();
  const { deleteOwnerAccount } = await load({ "server-only": {}, "./clients": { supabase: fake.supabase }, "./storage": { mediaStorage: s3.storage(fake.supabase.storage) } });
  return { ...fake, s3, run: () => deleteOwnerAccount("本人") };
}

test("写真と動画のファイルを先に消し、旅・持ち主・ログインの順に消す。本とREMORIはだれのものでもない状態に戻す", async () => {
  const t = await run({ memories: ["trip1", "trip2"], files: { "media/trip1": ["a.jpg", "b.mov"], "dishes/trip1": ["job.mp4"], "media/trip2": ["c.jpg"] } });
  await t.run();
  assert.deepEqual(t.store, { "media/trip1": [], "dishes/trip1": [], "media/trip2": [] });
  const ops = t.log.map((l) => l.slice(0, 2).join(" "));
  const at = (op) => ops.indexOf(op);
  assert.ok(at("remove media") < at("delete memories") && at("remove dishes") < at("delete memories"), "ファイルは旅より先に消す");
  assert.ok(at("delete memories") < at("delete owners") && at("delete owners") < ops.indexOf("deleteUser 本人"), "ログインのアカウントは最後");
  assert.deepEqual(t.log.find((l) => l[0] === "update" && l[1] === "books"), ["update", "books", "owner_id", "本人", { owner_id: null, linked_at: null }]);
  assert.deepEqual(t.log.find((l) => l[0] === "update" && l[1] === "remoris"), ["update", "remoris", "owner_id", "本人", { owner_id: null, linked_at: null }]);
  assert.deepEqual(t.log.find((l) => l[1] === "link_codes"), ["update", "link_codes", "used_by", "本人", { used_by: null }]);
  assert.deepEqual(t.log.find((l) => l[1] === "link_attempts"), ["delete", "link_attempts", "user_id", "本人", {}]);
  // ほかの人のものには触らない：どの条件も本人のIDだけ
  for (const l of t.log.filter((l) => ["select", "delete", "update"].includes(l[0]))) assert.equal(l[3], "本人");
});

test("旅がまだ無い人も消せる", async () => {
  const t = await run({ memories: [] });
  await t.run();
  assert.equal(t.log.filter((l) => l[0] === "list").length, 0);
  assert.ok(t.log.some((l) => l[0] === "deleteUser"));
});

test("途中で失敗したら、ログインのアカウントは消さずに止める（もう一度押せば続きから）", async () => {
  for (const failOn of ["remove media", "delete memories", "update books", "delete owners"]) {
    const t = await run({ memories: ["trip1"], files: { "media/trip1": ["a.jpg"] }, failOn });
    await assert.rejects(t.run(), failOn.startsWith("remove") ? /置き場/ : new RegExp(failOn));
    assert.ok(!t.log.some((l) => l[0] === "deleteUser"), `${failOn} のあとにログインを消さない`);
  }
});

test("ログインのアカウントがすでに無い（前回の途中で消えた）ときは、消せたものとして扱う", async () => {
  await (await run({ authStatus: 404 })).run();
  await assert.rejects((await run({ authStatus: 500 })).run());
});

test("消したはずのファイルが残り続けても、無限に回さずに止める", async () => {
  const t = await run({ memories: ["trip1"], files: { "media/trip1": ["a.jpg"] }, stickyFiles: true });
  await assert.rejects(t.run(), /置き場/);
  assert.ok(!t.log.some((l) => l[0] === "delete" && l[1] === "memories"));
});
