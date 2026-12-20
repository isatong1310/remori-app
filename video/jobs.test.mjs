// 書き出しの注文の処理（jobs.mjs）を、通信なしで確かめる（10/18 Codexの見直し⑤⑥）。実行：node --test video/jobs.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createJobs } from "./jobs.mjs";
import { renderProgress } from './progress.mjs';
import { buildEditPlan, validEditPlan } from './edit-plan.mjs';

test('本人の再注文を取り、前の失敗を残したまま再注文だけを完成させる', async () => {
  const db = fakeDb({ jobs: [{ id: 'old', memory_id: 'trip', status: 'failed' }, { id: 'retry', memory_id: 'trip', status: 'queued' }] });
  let rendered = 0;
  await createJobs({ supabase: db.supabase, storage: db.storage, propsFor: async id => { assert.equal(id, 'trip'); return { saved: true }; }, render: async props => { assert.equal(props.saved, true); rendered++; return Buffer.from('video'); }, log: () => {} }).processOne();
  assert.equal(rendered, 1);
  assert.equal(db.tables.render_jobs[0].status, 'failed');
  assert.equal(db.tables.render_jobs[1].status, 'done');
});

test('C3/C6：読み取り失敗・壊れたAI編集でも、既定の構成を偽レンダラーへ渡して注文を完成する', async () => {
  const db=fakeDb({jobs:[{id:'fallback',memory_id:'trip',status:'queued'}]});
  const edit=buildEditPlan({book:{version:1,memoryId:'trip',items:[],askedQuestionIds:[]},media:[{id:'p',kind:'photo'}],raw:{shots:'broken'}});
  await createJobs({supabase:db.supabase,storage:db.storage,log:()=>{},propsFor:async()=>({edit}),render:async props=>{
    assert.ok(validEditPlan(props.edit));assert.equal(props.edit.source,'fallback');assert.equal(props.edit.audio.length,0);assert.equal(props.edit.captions.length,0);
    return Buffer.from('fictional-render-result');
  }}).processOne();
  assert.equal(db.tables.render_jobs[0].status,'done');
});

test('進み具合で取得時刻を変えず、古い係・完了後の遅い更新を拒否する', async () => {
  const db = fakeDb({ jobs: [{ id: 'j', status: 'rendering', updated_at: 'first' }] });
  const writer = renderProgress(db.supabase, { id: 'j', claimedAt: 'first' });
  writer.report(.4); writer.report(.2); writer.report(NaN); await writer.flush();
  assert.equal(db.tables.render_jobs[0].progress, .4);
  assert.equal(db.tables.render_jobs[0].updated_at, 'first');
  db.tables.render_jobs[0].updated_at = 'second';
  writer.report(.8); await writer.flush(); assert.equal(db.tables.render_jobs[0].progress, .4);
  const second = renderProgress(db.supabase, { id: 'j', claimedAt: 'second' });
  second.report(1); await second.flush(); assert.equal(db.tables.render_jobs[0].progress, .99);
  db.tables.render_jobs[0].status = 'done'; db.tables.render_jobs[0].progress = 1;
  const late = renderProgress(db.supabase, { id: 'j', claimedAt: 'second' });
  late.report(.3); await late.flush(); assert.equal(db.tables.render_jobs[0].progress, 1);
});

test('写真だけのやり直しで進み具合を戻し、動画の到着後だけ100%にする', async () => {
  const db = fakeDb({ jobs: [{ id: 'j', memory_id: 'trip', status: 'queued' }] });
  let attempt = 0;
  const job = createJobs({ supabase: db.supabase, storage: db.storage, propsFor: async () => ({}), log: () => {}, render: async (_props, { onProgress }) => {
    attempt++;
    if (attempt === 1) { onProgress(.8); throw Error('動画の形式'); }
    assert.equal(db.tables.render_jobs[0].progress, 0);
    onProgress(.5); onProgress(1); return Buffer.from('video');
  } });
  await job.processOne();
  assert.equal(attempt, 2); assert.equal(db.tables.render_jobs[0].status, 'done'); assert.equal(db.tables.render_jobs[0].progress, 1);
});

// render_jobs・memories の行と、dishes バケットのファイルだけを持つ、にせのDB
function fakeDb({ jobs = [], memories = ["trip"], files = [] } = {}) {
  const tables = { render_jobs: jobs.map((j) => ({ ...j })), memories: memories.map((id) => ({ id })) };
  const dishes = new Set(files);
  const removed = [];
  const uploads = [];
  function query(table) {
    const filters = [];
    let patch = null;
    let wantRows = false;
    const rows = () => tables[table].filter((r) => filters.every((f) => f(r)));
    const q = {
      select() { wantRows = true; return q; },
      eq(c, v) { filters.push((r) => r[c] === v); return q; },
      lt(c, v) { filters.push((r) => r[c] < v); return q; },
      order() { return q; },
      limit() { return q; },
      update(values) { patch = values; return q; },
      async maybeSingle() { return { data: rows()[0] ?? null, error: null }; },
      async single() { return { data: rows()[0] ?? null, error: null }; },
      then(yes, no) {
        let result;
        if (patch) {
          const hit = rows();
          for (const r of hit) Object.assign(r, patch);
          result = { data: wantRows ? hit.map((r) => ({ id: r.id })) : null, error: null };
        } else result = { data: rows(), error: null };
        return Promise.resolve(result).then(yes, no);
      },
    };
    return q;
  }
  const supabase = {
    from: (table) => query(table),
    storage: {
      from: () => ({
        async list(folder, { search }) { return { data: [...dishes].filter((p) => p.startsWith(`${folder}/${search}`)).map((p) => ({ name: p.split("/")[1] })), error: null }; },
        async upload(path) { dishes.add(path); uploads.push(path); return { error: null }; },
        async remove(paths) { for (const p of paths) { dishes.delete(p); removed.push(p); } return { error: null }; },
        async createSignedUrl() { return { data: { signedUrl: "https://x/y?token=z" }, error: null }; },
      }),
    },
  };
  const storage = { finishErasures: async () => {}, from: (...args) => ({ ...supabase.storage.from(...args), purge: (...paths) => supabase.storage.from(...args).remove(...paths) }) };
  return { supabase, storage, tables, dishes, removed, uploads };
}

const old = new Date(Date.now() - 60 * 60 * 1000).toISOString();

test('通常完成と復旧完成で通知し、通知係が例外でも動画をfailedへ戻さない', async () => {
  for (const mode of ['normal', 'saved', 'stale']) {
    const db = fakeDb({ jobs: [{ id: 'j', memory_id: 'trip', status: mode === 'stale' ? 'rendering' : 'queued', updated_at: old, error: mode === 'stale' ? '書き出しが止まったのでやり直し2' : null }], files: mode === 'normal' ? [] : ['trip/j.mp4'] });
    let notifications = 0;
    const jobs = createJobs({ supabase: db.supabase, storage: db.storage, propsFor: async () => ({}), render: async () => Buffer.from('video'), log: () => {}, notifier: {
      checkReceipts: async () => { throw Error('受領票の接続失敗'); },
      notify: async () => { assert.equal(db.tables.render_jobs[0].status, 'done'); notifications++; throw Error('通知の接続失敗'); },
    } });
    await jobs.processOne(); assert.equal(db.tables.render_jobs[0].status, 'done'); assert.equal(notifications, 1, mode);
  }
});

test("書き出し中のまま止まった注文は、やり直しに戻す。3回止まったら失敗にする", async () => {
  const db = fakeDb({ jobs: [
    { id: "a", memory_id: "trip", status: "rendering", error: null, updated_at: old },
    { id: "b", memory_id: "trip", status: "rendering", error: "書き出しが止まったのでやり直し2", updated_at: old },
    { id: "c", memory_id: "trip", status: "rendering", error: null, updated_at: new Date().toISOString() },
  ] });
  const jobs = createJobs({ supabase: db.supabase, storage: db.storage, render: async () => { throw new Error("呼ばない"); }, log: () => {} });
  // 止まった注文を戻したあと、その1件を取り出して処理する（ここでは書き出しに失敗させる）
  await jobs.processOne();
  const byId = Object.fromEntries(db.tables.render_jobs.map((j) => [j.id, j]));
  assert.equal(byId.b.status, "failed");
  assert.match(byId.b.error, /3回止まった/);
  assert.equal(byId.c.status, "rendering", "まだ30分たっていない注文はそのまま");
  assert.notEqual(byId.a.status, "rendering", "止まった注文はやり直しに戻って、取り出された");
});

test("前回、動画の保存まで済んでいたら、書き出し直さずに完了にする", async () => {
  const db = fakeDb({ jobs: [{ id: "j", memory_id: "trip", status: "queued", updated_at: old }], files: ["trip/j.mp4"] });
  let renders = 0;
  const jobs = createJobs({ supabase: db.supabase, storage: db.storage, render: async () => { renders++; return Buffer.from("v"); }, log: () => {} });
  await jobs.processOne();
  assert.equal(renders, 0);
  assert.equal(db.tables.render_jobs[0].status, "done");
  assert.equal(db.tables.render_jobs[0].output_path, "trip/j.mp4");
});

test("書き出している間に旅が消されたら、動画を保存しない", async () => {
  const db = fakeDb({ jobs: [{ id: "j", memory_id: "trip", status: "queued", updated_at: old }] });
  const jobs = createJobs({
    supabase: db.supabase, storage: db.storage,
    propsFor: async () => ({}),
    // 書き出しの途中で、アカウントを消した（旅と注文が消えた）
    render: async () => { db.tables.memories = []; db.tables.render_jobs = []; return Buffer.from("v"); },
    log: () => {},
  });
  await jobs.processOne();
  assert.deepEqual(db.uploads, []);
});

test("保存した直後に旅が消されていたら、保存した動画を消す", async () => {
  const db = fakeDb({ jobs: [{ id: "j", memory_id: "trip", status: "queued", updated_at: old }] });
  const realUpload = db.supabase.storage.from().upload;
  const storageFrom = db.supabase.storage.from;
  db.supabase.storage.from = () => ({ ...storageFrom(), async upload(path) { const r = await realUpload(path); db.tables.memories = []; db.tables.render_jobs = []; return r; } });
  const jobs = createJobs({ supabase: db.supabase, storage: db.storage, propsFor: async () => ({}), render: async () => Buffer.from("v"), log: () => {} });
  await jobs.processOne();
  assert.equal(db.removed.length, 1);
  assert.match(db.removed[0], /^trip\/j-\d+\.mp4$/, "取った時刻つきの、この係の保存先");
  assert.equal(db.dishes.size, 0);
});

test("ふつうに書き出せたら、保存して完了にする。失敗の記録に署名付きURLの鍵を残さない", async () => {
  const db = fakeDb({ jobs: [{ id: "j", memory_id: "trip", status: "queued", updated_at: old }] });
  await createJobs({ supabase: db.supabase, storage: db.storage, propsFor: async () => ({}), render: async () => Buffer.from("v"), log: () => {} }).processOne();
  assert.equal(db.tables.render_jobs[0].status, "done");
  assert.match(db.tables.render_jobs[0].output_path, /^trip\/j-\d+\.mp4$/);
  assert.ok(db.dishes.has(db.tables.render_jobs[0].output_path));

  const db2 = fakeDb({ jobs: [{ id: "k", memory_id: "trip", status: "queued", updated_at: old }] });
  await createJobs({ supabase: db2.supabase, storage: db2.storage, propsFor: async () => ({}), render: async () => { throw new Error("fetch https://x/sign/a.jpg?token=SECRET failed"); }, log: () => {} }).processOne();
  assert.equal(db2.tables.render_jobs[0].status, "failed");
  assert.ok(!db2.tables.render_jobs[0].error.includes("SECRET"), db2.tables.render_jobs[0].error);
});

test("止まったと見なされて別の係が取り直した注文を、古い係の失敗で上書きしない", async () => {
  const db = fakeDb({ jobs: [{ id: "j", memory_id: "trip", status: "queued", updated_at: old }] });
  const jobs = createJobs({
    supabase: db.supabase, storage: db.storage,
    propsFor: async () => ({}),
    // 書き出しの途中で、別の係がこの注文を取り直した（取った時刻が変わった）
    render: async () => { Object.assign(db.tables.render_jobs[0], { updated_at: "別の係が取った時刻" }); throw new Error("PCがスリープから戻って失敗"); },
    log: () => {},
  });
  await jobs.processOne();
  assert.equal(db.tables.render_jobs[0].status, "rendering");
  assert.equal(db.tables.render_jobs[0].updated_at, "別の係が取った時刻");
});

test("古い係が後から保存しても、新しい係の動画を上書きしない（保存先が取り直しごとにちがう）", async () => {
  const db = fakeDb({ jobs: [{ id: "j", memory_id: "trip", status: "queued", updated_at: old }] });
  let newPath = null;
  const jobs = createJobs({
    supabase: db.supabase, storage: db.storage,
    propsFor: async () => ({}),
    // 書き出しの途中で、別の係が取り直して完成させた
    render: async () => {
      newPath = "trip/j-999.mp4";
      db.dishes.add(newPath);
      Object.assign(db.tables.render_jobs[0], { status: "done", output_path: newPath, updated_at: "別の係が完成させた時刻" });
      return Buffer.from("古い係の動画");
    },
    log: () => {},
  });
  await jobs.processOne();
  assert.equal(db.tables.render_jobs[0].output_path, newPath, "完成した注文はそのまま");
  assert.ok(db.dishes.has(newPath), "新しい係の動画は残る");
  assert.deepEqual(db.removed, [], "古い係も自分の動画を消さない（採用されているかもしれない）");
});

test("完了の記録が通って返事だけ失われても、動画を消さない（今の注文の行で、自分の記録だと分かる）", async () => {
  const db = fakeDb({ jobs: [{ id: "j", memory_id: "trip", status: "queued", updated_at: old }] });
  const realFrom = db.supabase.from;
  let failed = false;
  db.supabase.from = (table) => {
    const q = realFrom(table);
    if (table !== "render_jobs") return q;
    const realUpdate = q.update;
    q.update = (values) => {
      const r = realUpdate(values);
      if (values.status === "done" && !failed) {
        // 1回目：DBでは更新できたが、返事が失われた
        const realThen = r.then;
        r.then = (yes, no) => realThen(() => { failed = true; return yes({ data: null, error: { message: "network" } }); }, no);
      }
      return r;
    };
    return q;
  };
  await createJobs({ supabase: db.supabase, storage: db.storage, propsFor: async () => ({}), render: async () => Buffer.from("v"), log: () => {} }).processOne();
  assert.equal(db.tables.render_jobs[0].status, "done");
  assert.deepEqual(db.removed, []);
  assert.ok(db.dishes.has(db.tables.render_jobs[0].output_path));
});

test("別の係がこの係の動画を採用して完了にしていたら、戻ってきた古い係はその動画を消さない", async () => {
  const db = fakeDb({ jobs: [{ id: "j", memory_id: "trip", status: "queued", updated_at: old }] });
  const jobs = createJobs({
    supabase: db.supabase, storage: db.storage,
    propsFor: async () => ({}),
    render: async () => Buffer.from("古い係の動画"),
    log: () => {},
  });
  // 保存の直後に、別の係がこの動画を「前回できていた動画」として採用して完了にした
  const storageFrom = db.supabase.storage.from;
  db.supabase.storage.from = () => ({ ...storageFrom(), async upload(path) {
    db.dishes.add(path); db.uploads.push(path);
    Object.assign(db.tables.render_jobs[0], { status: "done", output_path: path, updated_at: "別の係の時刻" });
    return { error: null };
  } });
  await jobs.processOne();
  assert.equal(db.tables.render_jobs[0].status, "done");
  assert.deepEqual(db.removed, []);
});

test("保存の返事が失われ、確かめの一覧も読めないときは、失敗にせず書き出し中のまま残す（30分後に戻って、保存済みの動画で完了できる）", async () => {
  const db = fakeDb({ jobs: [{ id: "j", memory_id: "trip", status: "queued", updated_at: old }] });
  const storageFrom = db.supabase.storage.from;
  db.supabase.storage.from = () => ({
    ...storageFrom(),
    async upload(path) { db.dishes.add(path); return { error: { message: "network" } }; },
    async list(folder, opts) { return opts?.search?.endsWith(".mp4") ? { data: null, error: { message: "network" } } : storageFrom().list(folder, opts); },
  });
  await createJobs({ supabase: db.supabase, storage: db.storage, propsFor: async () => ({}), render: async () => Buffer.from("v"), log: () => {} }).processOne();
  assert.equal(db.tables.render_jobs[0].status, "rendering");
  assert.equal(db.dishes.size, 1, "動画は残っている");
});

test("3回目に止まった注文でも、保存までできていたら、その動画で完了にする", async () => {
  const db = fakeDb({ jobs: [{ id: "b", memory_id: "trip", status: "rendering", error: "書き出しが止まったのでやり直し2", updated_at: old }], files: ["trip/b-123.mp4"] });
  await createJobs({ supabase: db.supabase, storage: db.storage, render: async () => { throw new Error("呼ばない"); }, log: () => {} }).processOne();
  assert.equal(db.tables.render_jobs[0].status, "done");
  assert.equal(db.tables.render_jobs[0].output_path, "trip/b-123.mp4");
});

test("前にできた動画があるか確かめられないときは、書き直さずに書き出し中のまま残す", async () => {
  const db = fakeDb({ jobs: [{ id: "j", memory_id: "trip", status: "queued", updated_at: old }] });
  const storageFrom = db.supabase.storage.from;
  db.supabase.storage.from = () => ({ ...storageFrom(), async list() { return { data: null, error: { message: "network" } }; } });
  let renders = 0;
  await createJobs({ supabase: db.supabase, storage: db.storage, propsFor: async () => ({}), render: async () => { renders++; return Buffer.from("v"); }, log: () => {} }).processOne();
  assert.equal(renders, 0);
  assert.equal(db.tables.render_jobs[0].status, "rendering");
});
