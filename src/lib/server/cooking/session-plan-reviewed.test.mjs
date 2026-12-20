import test from "node:test";
import assert from "node:assert/strict";
import { database, loader } from "../../../../scripts/sim-kizuki/runtime.mjs";

const pure = loader({});
const { createMaterialBook, addMaterial } = await pure("src/lib/server/cooking/material-book.ts");
const { reviewedMaterials } = await pure("src/lib/server/cooking/word-materials.ts");
const { materialReplyReviewNotes } = await pure("src/lib/server/cooking/material-honesty.ts");
const current = { id: "fiction-now", owner_id: "fiction-owner", title: "架空の夕方", start_date: "2026-07-10", end_date: "2026-07-10", companions: null, companions_note: null, place_name: "架空の河原" };
const previous = { id: "fiction-before", owner_id: current.owner_id, status: "served", title: "架空の風車散歩", start_date: "2026-06-02", end_date: "2026-06-02", companions: null, companions_note: null, place_name: "架空の岬" };
const confirmedQuote = "風車の前で、ぼくが先に足を止めた。";
const confirmedKeep = "ナギと風の音を聞いたことを覚えていたい。";
const reviewed = () => reviewedMaterials(createMaterialBook(previous.id), { state: "confirmed", quote: confirmedQuote, keep_quote: confirmedKeep, speech: [] });

async function fixture({ book = reviewed(), failure = null, revisit = null, trips = [previous] } = {}) {
  const db = database();
  db.tables.memories = [...trips, { ...current, status: "draft" }];
  db.tables.trip_cards = trips.map((trip) => ({ memory_id: trip.id, card: { quotes: ["古いカードの訂正前の言葉"], mood: { word: "", temperature: null } } }));
  const reads = [], errors = [];
  const load = loader({
    "server-only": {}, "../clients": { supabase: db },
    "../kizuki/talk": { claimCarriedQuestion: async () => null },
    "./hypothesis-note": { loadHypothesisNote: async () => null },
    "./revisit": { claimRevisit: async () => revisit },
    "./material-store": { loadMaterialBook: async (id) => { reads.push(id); if (failure) throw failure; return book; } },
    "../log": { logError: (...args) => errors.push(args) },
  });
  const session = await load("src/lib/server/cooking/session-plan.ts");
  const plan = await session.buildSessionPlan(current);
  return { plan, text: session.sessionPlanText(plan), reads, errors };
}

test("C2/C4 言葉の確認後の同じ素材帳から、動画の原文を次の具体的な問いへ戻す", async () => {
  const foreign = { ...previous, id: "foreign-newer", owner_id: "another-owner", end_date: "2026-07-09" };
  const unfinished = { ...previous, id: "unfinished-newer", status: "draft", end_date: "2026-07-08" };
  const result = await fixture({ trips: [previous, foreign, unfinished] });
  assert.deepEqual(result.reads, [previous.id], "持ち主と完了状態で選んだ隣の思い出だけを読む");
  assert.equal(result.plan.connection.key, "connection_scene");
  for (const original of [previous.title, confirmedQuote, confirmedKeep]) assert.ok(result.text.includes(original));
  assert.ok(!result.text.includes("古いカードの訂正前の言葉"));
  assert.ok(result.text.includes("自己理解=valued") && result.text.includes("具体的な場面"));
  assert.deepEqual(result.plan.connection.confirmed_words, [confirmedQuote, confirmedKeep]);
});

test("前に本人が確かめた気持ちは原文引用で渡し、今回の気持ちへ移さない", () => {
  const book=createMaterialBook(current.id), past='姉妹で歩いて、ほっとした。';
  assert.deepEqual(materialReplyReviewNotes({content:[{type:'text',text:`前は「${past}」って話していたね。`} ]},book,[past]),[]);
  assert.ok(materialReplyReviewNotes({content:[{type:'text',text:'今回は姉妹で歩いて、ほっとしたんだね。'}]},book,[past]).length>0);
});

test("動画を見返した回答があれば、確認済みの動画の言葉より優先する", async () => {
  const revisit = { id: "fiction-revisit", memory_id: previous.id, title: previous.title, answer: "今はこの風の音で立ち止まれたことを思い出す。", created_at: "2026-07-01T03:00:00Z" };
  const result = await fixture({ revisit });
  assert.equal(result.plan.connection.key, "revisit_callback");
  assert.equal(result.plan.connection.revisit_id, revisit.id);
  assert.ok(result.text.includes(revisit.answer));
  assert.ok(!result.text.includes(confirmedQuote));
  assert.deepEqual(result.reads, [], "優先する見返し回答があれば別の素材を重ねない");
});

test("素材帳がない古い思い出でも次の会話を止めない", async () => {
  for (const options of [{ book: null }, { failure: new Error("fictional missing materials") }]) {
    const result = await fixture(options);
    assert.equal(result.plan.connection.key, "quote_callback");
    assert.ok(result.text.includes("古いカードの訂正前の言葉"));
    assert.equal(result.errors.length, options.failure ? 1 : 0);
  }
});

test("不確か・引退済み・読み取り由来の確認語と、別の思い出の帳面を使わない", async () => {
  for (const change of [{ sure: false }, { retired: true }, { source: "reading" }, { supersededBy: "replacement" }]) {
    let book = createMaterialBook(previous.id);
    book = addMaterial(book, { id: "review:words", kind: "words", source: "owner", sure: true, text: "使ってはいけない架空の候補", uses: { video: ["quote"], self: ["valued"] }, ...change });
    const result = await fixture({ book });
    assert.equal(result.plan.connection.key, "quote_callback");
    assert.ok(!result.text.includes("使ってはいけない架空の候補"));
  }
  const result = await fixture({ book: { ...reviewed(), memoryId: "another-memory" } });
  assert.ok(!result.text.includes(confirmedQuote));
});

test("確かめた言葉は再保存した最新原文を使い、カードや原文を更新しない", async () => {
  const corrected = "ぼくが先ではなく、ナギが立ち止まった。";
  const book = reviewedMaterials(reviewed(), { state: "confirmed", quote: corrected, keep_quote: confirmedKeep, speech: [] });
  const original = JSON.stringify(book);
  const result = await fixture({ book });
  assert.ok(result.text.includes(corrected) && !result.text.includes(confirmedQuote));
  assert.equal(JSON.stringify(book), original);
});
