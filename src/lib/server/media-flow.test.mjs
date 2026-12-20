import test from "node:test";
import assert from "node:assert/strict";
import { database, loader } from "../../../scripts/sim-kizuki/runtime.mjs";
import { fakeS3, uploadForm } from "./media-storage.fixture.mjs";
import { createJobs } from "../../../video/jobs.mjs";
import { createSweep } from "../../../video/sweep.mjs";
import * as editingApi from '../../../video/edit-plan.mjs';

const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ctx = { params: Promise.resolve({ pageId: "page" }) };
const request = (body, method = "POST") => new Request("https://example.invalid/api", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

async function fixture() {
  const db = database(), s3 = fakeS3({ pageSize: 2 }), storage = s3.storage(), held = new Set(), errors = [];
  db.tables.memories = [{ id, owner_id: "owner", page_id: "page", title: "海の旅", start_date: "2026-10-01", end_date: "2026-10-01", mode: "short", status: "collecting" }];
  // FKの連動削除と注文の初期状態だけ補う。S3にもAIにも通信しない。
  const originalFrom = db.from;
  db.from = (table) => {
    const q = originalFrom(table), insert = q.insert, remove = q.delete;
    q.lt = () => q;
    q.insert = (values) => insert(table === "render_jobs" ? { status: "queued", ...values } : values);
    q.delete = () => {
      if (table === "memories") {
        const then = q.then;
        q.then = (yes, no) => then((result) => {
          const ids = result.data.map((m) => m.id);
          for (const name of ["media", "render_jobs", "recipes", "conversation_messages"]) db.tables[name] = (db.tables[name] ?? []).filter((r) => !ids.includes(r.memory_id));
          return yes(result);
        }, no);
      }
      return remove();
    };
    return q;
  };
  db.auth = { admin: { deleteUser: async () => ({ error: null }) } };
  const prep = { summary: "海辺での時間", items: [{ index: 1, scene: "砂浜に寄せる波", people: "なし", mood: "静か", ask: "どんな時間だった？", duplicate_of: null, importance: 4 }], unknowns: ["残したい理由"], highlights: [1] };
  let prepCalls = 0, chatCalls = 0, lastChat;
  const confirmed = { label: "波の音", sentence: "「波の音を残したい。」が、今回残したいことなのかも。", inner: "「海が好き。」と「波の音を残したい。」が、この思い出でつながっているのかも。" };
  const anthropic = {
    messages: { parse: async (input) => {
      prepCalls++;
      const images = input.messages[0].content.filter((b) => b.type === "image");
      assert.equal(images.length, 1);
      assert.match(images[0].source.url, /test-bucket\.invalid\/media\//);
      return { parsed_output: prep, stop_reason: "end_turn" };
    } },
    beta: { messages: { stream: (input) => {
      chatCalls++; lastChat = input;
      // 選択→出来事→残す理由→その一瞬→本人が確かめる→動画を、実際の履歴と素材帳で通す。
      const questions = [
        "この思い出から、いちばん残したい一枚を選んでくれる？[[pick]][[question:pick]]",
        "この写真を撮る直前は、何をしていた？[[photo:1]][[question:photo]]",
        "この写真を見せるなら、その時間のどの出来事を伝えたい？[[photo:1]][[question:tell_someone]]",
        "この写真を動画の最後に残すなら、何を覚えておきたい？[[photo:1]][[keep]][[question:keep_private]]",
        "波の音の、どの瞬間をもう一度聞きたい？[[photo:1]][[question:deepen_keep]]",
        "音を聞いて足を止めるのは、ふだんもしていること？[[photo:1]][[question:surprise_self]]",
      ];
      assert.equal(input.tool_choice?.type !== "none" && input.tools.some(tool => tool.name === "propose_insight"), chatCalls === 7, "本人の返事を6回受けた7回目だけ、仮説の道具を選べる");
      if (chatCalls <= questions.length) return { finalMessage: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: questions[chatCalls - 1] }] }) };
      if (chatCalls === 7) return { finalMessage: async () => ({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "proposal", name: "propose_insight", input: confirmed }] }) };
      return { finalMessage: async () => ({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "finish", name: "finish_cooking", input: {
        title: "海の旅", scenes: [{ media: 1, caption: "砂浜に寄せる波" }, { media: 2, caption: "" }], quote: "海が好き。", keep_quote: "波の音を残したい。", insight_label: confirmed.label, insight_sentence: confirmed.sentence, closing: "この時間を結んでおくね。",
      } }] }) };
    } } },
  };
  // 土台の写真準備もストリームを使う。外部へ出さず、従来の架空の応答を返す。
  anthropic.messages.stream = input => ({ on() {}, finalMessage: () => anthropic.messages.parse(input) });
  const load = loader({
    "server-only": {},
    '../../../../video/edit-plan.mjs': editingApi,
    "src/lib/server/cooking/reading.ts": { readMedia: async (media) => { prepCalls++; const photo = media.find(m => m.kind === 'photo'); assert.match(photo.url, /test-bucket\.invalid\/media\//); return { version: 1, status: "partial", clips: {}, photos: { [photo.id]: { what: "砂浜に寄せる波", sure: true, subject: null, detail: null, people: 0, energy: 4, colors: [] } }, unread: media.filter(m => m.kind === 'video').map(m => m.id), metrics: { elapsedMs: 1, frames: 0, transcribedSeconds: 0, estimatedUsd: 0 } }; } },
    "src/lib/server/clients.ts": { supabase: db, anthropic, MODEL: "fake", MODELS: { prep: "fake" } },
    "src/lib/server/storage.ts": { mediaStorage: storage },
    "src/lib/server/api.ts": { jsonError: (status, error, errorCode) => Response.json({ error, errorCode }, { status }), parseBody: async (req, schema) => schema.safeParse(await req.json()), requireMemory: async () => structuredClone(db.tables.memories[0]) },
    "src/lib/server/locks.ts": { acquireLock: async (name) => { if (held.has(name)) return null; held.add(name); return "held"; }, releaseLock: async (name) => held.delete(name) },
    "src/lib/server/limits.ts": { aiLimitReached: async () => null, AI_LIMIT_MESSAGES: {} },
    "src/lib/server/log.ts": { logError: (_label, error) => errors.push(error) },
    "src/lib/server/usage.ts": { logUsage: async () => {} },
    "src/lib/server/remori.ts": { remoriOpenSeconds: async () => 123 },
    "src/lib/server/cooking/layer-context.ts": { layeredPastText: async () => "" },
    "src/lib/server/cooking/session-plan.ts": { sessionPlanFor: async () => ({ carry: null }), sessionPlanText: () => "" },
    "src/lib/server/kizuki/talk.ts": { releaseCarriedQuestion: async () => {}, saveCarriedAnswer: async () => {} },
    "src/lib/server/kizuki/insight.ts": { makeInsight: async () => {} },
    "src/lib/server/book-summary.ts": { ensureBookSummary: async () => {} },
    "src/lib/server/cooking/hypothesis-note.ts": { rebuildHypothesisNote: async () => {} },
    "src/lib/server/owners.ts": { listOwnerBooks: async () => [{ id: "book", pages: db.tables.memories.map((m) => ({ id: "page", status: m.status, title: m.title, photoPath: db.tables.media[0]?.storage_path })) }] },
    "src/lib/server/auth-proof.ts": { indexPageId: () => "index_test" },
    "src/lib/server/home.ts": { resolveIndexPageId: async () => "page" },
    "next/server": { after: () => {} },
  });
  const route = (name) => load(`src/app/api/p/[pageId]/${name}/route.ts`);
  return { db, s3, storage, load, route, held, errors, counts: () => ({ prepCalls, chatCalls }), chatInput: () => lastChat };
}

test("送る→届いた確認→写真の準備→会話→動画→見る→結ぶ→アカウント削除がS3差し替えでつながる", async () => {
  const f = await fixture();
  const uploads = await f.route("uploads"), media = await f.route("media");
  const response = await uploads.POST(request({ files: [{ kind: "photo", contentType: "image/jpeg", size: 5 }, { kind: "video", contentType: "video/mp4", size: 5 }] }), ctx);
  assert.equal(response.status, 200);
  const sent = (await response.json()).uploads;
  const items = sent.map((u, i) => ({ path: u.path, kind: i ? "video" : "photo", durationSec: i ? 20 : null }));
  assert.equal((await media.POST(request({ items }), ctx)).status, 400, "未着は登録しない");
  for (const [i, upload] of sent.entries()) await uploadForm(f.s3, upload.path, "bytes", i ? "video/mp4" : "image/jpeg");
  assert.equal((await media.POST(request({ items }), ctx)).status, 200);
  assert.equal((await media.POST(request({ items }), ctx)).status, 200, "同じ登録の再送");
  assert.equal(f.db.tables.media.length, 2);
  const status = await f.route("status");
  assert.equal((await status.POST(request({ to: "cooking" }), ctx)).status, 200);
  const prep = await f.route("prep");
  assert.equal((await prep.POST(request({}), ctx)).status, 200);
  assert.equal((await prep.POST(request({}), ctx)).status, 200);
  assert.equal(f.counts().prepCalls, 1, "S3の写真メモで再利用");
  assert.ok(f.s3.current(`media/${id}/_prep.json`));
  const chat = await f.route("chat");
  const converse = async (body) => (await (await chat.POST(request(body), ctx)).text()).trim().split("\n").map(JSON.parse);
  let question = await converse({ kind: "start" });
  const answers = ["[[photo:1]]", "海が好き。砂浜で波の音を聞いていた。", "波が足元まで来て、足を止めた。", "波の音を残したい。", "波が引くとき、小石が転がる音がした瞬間。", "普段も気になる音がしたら立ち止まる。"];
  for (const [index, text] of answers.entries()) {
    assert.ok(!question.some(e => e.t === "finished" || e.t === "insight" || e.t === "error"), "6回目までは質問の返事を待つ");
    if (index === 3) assert.ok(question.filter(e => e.t === "text").map(e => e.v).join("").includes("何を覚えておきたい"));
    question = await converse({ kind: "message", text });
  }
  const proposal = question.find(e => e.t === "insight");
  assert.ok(proposal, "本人の二つの原文で確かめる");
  const events = await converse({ kind: "reaction", insightId: proposal.id, reaction: "yes" });
  assert.deepEqual(f.errors, []);
  assert.equal(f.counts().chatCalls, 8, "6問・7回目の提案・確認後の締めを再生成せず通す");
  assert.ok(events.some((e) => e.t === "finished"));
  assert.ok(events.filter(e => e.t === "text").map(e => e.v).join("").includes("この時間を結んでおくね"));
  assert.equal(f.db.tables.recipes[0].plan.insight_sentence, proposal.sentence, "本人が確かめた仮説を動画へ渡す");
  assert.ok(f.chatInput().system.some((s) => s.text.includes("砂浜に寄せる波")), "保存した写真メモを会話へ渡す");
  assert.equal(f.db.tables.render_jobs.length, 1);
  let renderProps;
  const jobs = createJobs({ supabase: f.db, storage: f.storage, log: () => {}, render: async (props) => { renderProps = props; return Buffer.from("mp4"); } });
  assert.equal(await jobs.processOne(), true);
  assert.equal(renderProps.scenes.length, 2);
  assert.ok(renderProps.scenes.every((s) => s.src.startsWith("https://test-bucket.invalid/media/")));
  assert.equal(f.s3.signed.filter((s) => s.command.constructor.name === "GetObjectCommand" && s.options.expiresIn === 7200).length, 2);
  const job = f.db.tables.render_jobs[0];
  assert.equal(job.status, "done");
  assert.equal(f.s3.current(`dishes/${job.output_path}`).Body.toString(), "mp4");
  const memories = await f.load("src/lib/server/memories.ts");
  assert.match((await memories.latestVideo(id)).url, /dishes\//);
  assert.equal(f.s3.signed.at(-1).options.expiresIn, 123, "タッチ残り時間を維持");
  const bind = await f.route("bind");
  assert.equal((await (await bind.POST(request({}), ctx)).json()).firstTime, true);
  assert.equal((await (await bind.POST(request({}), ctx)).json()).firstTime, false);
  const account = await f.load("src/lib/server/account.ts");
  await account.deleteOwnerAccount("owner");
  assert.equal(f.db.tables.memories.length, 0);
  assert.ok([...f.s3.versions.entries()].filter(([key]) => /^(media|dishes)\//.test(key)).every(([, versions]) => versions.length === 0));
  assert.equal(f.held.size, 0);
});

test("上限・別の旅のパス・未着・ロック競合を拒否し、署名を濫発しない", async () => {
  const f = await fixture(), uploads = await f.route("uploads"), media = await f.route("media");
  const file = { kind: "photo", contentType: "image/jpeg", size: 1 };
  assert.equal((await uploads.POST(request({ files: [{ ...file, size: 50 * 1024 * 1024 + 1 }] }), ctx)).status, 413);
  assert.equal((await uploads.POST(request({ files: [{ ...file, contentType: "video/mp4" }] }), ctx)).status, 400);
  assert.equal(f.s3.signed.length, 0);
  const invalid = { path: `other/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.jpg`, kind: "photo" };
  assert.equal((await media.POST(request({ items: [invalid] }), ctx)).status, 400);
  f.held.add(`media-${id}`);
  assert.equal((await uploads.POST(request({ files: [file] }), ctx)).status, 409);
  f.held.clear();
  await f.storage.from("media").upload(`locks/uploads-${id}-ledger.json`, JSON.stringify({ since: Date.now(), issued: 100 }), { contentType: "application/json" });
  assert.equal((await uploads.POST(request({ files: [file] }), ctx)).status, 429);
  assert.equal(f.s3.signed.length, 0);
});

test("結ぶ前の削除後にS3が失敗しても依頼が残り、係が全版を消し直す。通常sweepは版を残す", async () => {
  const f = await fixture();
  f.s3.put(`media/${id}/old.jpg`, "old"); f.s3.put(`media/${id}/old.jpg`, "new");
  f.s3.fault.partialDelete = true;
  const trip = await f.load("src/lib/server/delete-trip.ts");
  await assert.rejects(trip.deleteUnboundTrip("owner", "page"));
  assert.equal(f.db.tables.memories.length, 0);
  assert.ok(f.s3.current(`_erasure/${id}.json`));
  f.s3.fault.partialDelete = false;
  await f.storage.finishErasures(f.db);
  assert.equal(f.s3.versions.get(`media/${id}/old.jpg`).length, 0);

  const orphan = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  await f.storage.from("media").upload(`${orphan}/orphan.jpg`, "orphan", { contentType: "image/jpeg" });
  const lockStorage = { from: () => ({ list: async () => ({ data: [] }) }) };
  const result = await createSweep({ supabase: { ...f.db, storage: lockStorage }, storage: f.storage, dryRun: true, log: () => {} }).run();
  assert.equal(result.orphanFiles, 1);
  assert.ok(!f.s3.current(`media/${orphan}/orphan.jpg`).DeleteMarker);
  await f.storage.from("media").remove([`${orphan}/orphan.jpg`]);
  assert.equal(f.s3.versions.get(`media/${orphan}/orphan.jpg`).length, 2);
});

test("選択した写真だけの削除でも、遅れて来たPUTを再登録せず、版ごと回収する", async () => {
  const f = await fixture(), media = await f.route("media");
  const fileId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", path = `${id}/${fileId}.jpg`;
  f.db.tables.media = [{ id: fileId, memory_id: id, storage_path: path, kind: "photo" }];
  f.s3.put(`media/${path}`, "old"); f.s3.put(`media/${path}`, "new");
  assert.equal((await media.DELETE(request({ id: fileId }, "DELETE"), ctx)).status, 200);
  assert.equal(f.s3.versions.get(`media/${path}`).length, 0);
  await uploadForm(f.s3, path, "late");
  assert.equal((await media.POST(request({ items: [{ path, kind: "photo" }] }), ctx)).status, 400);
  await f.storage.finishErasures(f.db);
  assert.equal(f.s3.versions.get(`media/${path}.incoming`).length, 0);
  assert.equal(f.db.tables.memories.length, 1, "旅自体は残す");
});
