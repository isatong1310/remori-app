import test from "node:test";
import assert from "node:assert/strict";
import { loader } from "../../../../scripts/sim-kizuki/runtime.mjs";
const load = loader({});
const materials = await load("src/lib/server/cooking/material-book.ts");
const questions = await load("src/lib/server/cooking/question-map.ts");
const { createMaterialBook, addMaterial, confirmMaterial, trustedMaterials, filledMaterialUses, materialContext, parseMaterialBook } = materials;
const { QUESTION_MAP, OPENINGS, QUESTIONS, KEEP_PROBES, DEEPEN_PROBES, CONNECTION_PROBES, questionMapErrors, nextQuestion, recordAnswer } = questions;
const registration = { title: "架空の灯台の休日", who: "友だち・ナギ", where: "架空の岬", when: "2026-05-02〜2026-05-03" };
const empty = () => createMaterialBook("fictional-memory", registration);
const reading = (over = {}) => ({ id: "reading:1", kind: "scene", source: "reading", sure: true, text: "赤い風車が回っている", mediaId: "media-1", uses: { video: ["scene"], self: [] }, ...over });

test("C1 台本・深掘り・残したい理由・前回の問いをすべて地図で検査する", () => {
  assert.equal(QUESTION_MAP.length, OPENINGS.length + QUESTIONS.length + KEEP_PROBES.length + DEEPEN_PROBES.length + CONNECTION_PROBES.length);
  // 1102_07：「持ってきた問い」も使い先を説明する対象に含める（意味の表）。
  // 数だけを固定せず、前回の問いの原文を今回の回答につなぐ項目を検査する。
  const carried = QUESTION_MAP.find(q => q.key === "carried_question");
  assert.equal(carried.group, "connection");
  assert.equal(carried.axis, "after");
  assert.equal(carried.requiresScene, true);
  assert.match(carried.text, /原文/);
  assert.deepEqual(questionMapErrors(), []);
  for (const group of ["opening", "question", "keep", "deepen", "connection"]) assert.ok(QUESTION_MAP.some((q) => q.group === group));
  assert.ok(questionMapErrors([{ ...QUESTION_MAP[0], videoSlot: null, axis: null, ease: "" }]).length === 2);
  assert.ok(QUESTION_MAP.every((q) => !["who", "where", "when"].includes(q.kind)));
});

test("素材帳は登録の4項目を共用し、空欄を想像で埋めない", () => {
  assert.deepEqual(empty().items.map((item) => [item.kind, item.text, item.sure]), Object.entries(registration).map(([kind, text]) => [kind, text, true]));
  assert.equal(createMaterialBook("empty").items.length, 0);
  assert.deepEqual(filledMaterialUses(empty()), { video: ["opening"], self: [] });
  assert.equal(addMaterial(empty(), reading({ text: "" })).items.length, 4);
});

test("C3 あやしい読み取りは断定の文脈にも埋まった枠にも入らず、本人の訂正だけが確かになる", () => {
  const uncertain = addMaterial(empty(), reading({ sure: false, kind: "sound", text: "姉さん大好き", uses: { video: ["sound"], self: ["role"] } }));
  assert.equal(trustedMaterials(uncertain).length, 4);
  assert.deepEqual(filledMaterialUses(uncertain), { video: ["opening"], self: [] });
  assert.equal(materialContext(uncertain).includes("姉さん大好き"), false);
  assert.strictEqual(confirmMaterial(uncertain, "reading:1", "うん"), uncertain);
  const confirmed = confirmMaterial(uncertain, "reading:1", "風車が大きい");
  assert.equal(confirmed.items.find((item) => item.id === "reading:1").text, "姉さん大好き", "原文を改変しない");
  assert.equal(trustedMaterials(confirmed).at(-1).source, "owner");
  assert.equal(trustedMaterials(confirmed).at(-1).text, "風車が大きい");
  assert.equal(materialContext(confirmed).includes("姉さん大好き"), false);
});

test("読み取りに自己理解の物差しが紛れても、本人の役まわりを推定しない", () => {
  const book = addMaterial(empty(), reading({ uses: { video: ["scene"], self: ["role", "valued"] } }));
  assert.deepEqual(filledMaterialUses(book).self, []);
});

// 会話はすべて架空、AIの返事は固定。実際に使う選択・回答記録関数を通す。
const conversations = [
  { name: "よく話す人", answers: ["風車の前でナギと足を止めた。長い散歩のあとだったので、しばらく二人ともしゃべらず風の音を聞いていた。", "帰りは自分が先に立って歩いた。", "予定では岬までだったけど、風車を見て遠回りした。", "風の音を忘れたくない。"] },
  { name: "短く答える人", answers: ["風車", "先に歩いた", "遠回りした", "音を残したい"] },
  { name: "声の誤りが多い人", answers: ["えっと、ふうしゃのまえで、なんか、あしがとまって", "さきにあるいた、えっと、ぼくが", "とおまわり、いや、岬までの予定を変えた", "かぜのおとをおぼえていたい"] },
];
for (const fixture of conversations) test(`C2 ${fixture.name}：空き枠から聞き、登録を聞き直さない`, () => {
  let book = addMaterial(empty(), reading());
  const transcript = [];
  const first = nextQuestion(book, { groups: ["opening"] });
  assert.equal(first.key, "feeling");
  for (let i = 0; i < fixture.answers.length; i++) {
    const groups = i === 0 ? ["opening"] : i === 3 ? ["keep"] : ["question"];
    const q = nextQuestion(book, { groups });
    assert.ok(q);
    const filledBefore = filledMaterialUses(book);
    assert.ok((q.videoSlot && !filledBefore.video.includes(q.videoSlot)) || (q.axis && !filledBefore.self.includes(q.axis)), "埋まった枠だけの問いは選ばない");
    assert.ok(!["who", "where", "when", "title"].includes(q.kind));
    transcript.push({ assistant: q.text, owner: fixture.answers[i] });
    book = recordAnswer(book, q.key, fixture.answers[i], { mediaId: "media-1", id: `owner:${i}` });
    assert.equal(book.items.at(-1).text, fixture.answers[i], "本人の原文をそのまま保持");
  }
  assert.equal(transcript.length, 4);
  assert.equal(book.items.filter((item) => item.source === "owner").length, 4);
  assert.ok(filledMaterialUses(book).video.includes("peak"));
  assert.ok(filledMaterialUses(book).video.includes("ending"));
  assert.deepEqual(book.items.filter((item) => item.source === "registration").map((item) => item.text), Object.values(registration));
});

test("わからない・聞き違いのままの答えは材料のあるふりをしない", () => {
  let book = addMaterial(empty(), reading());
  const q = nextQuestion(book, { groups: ["keep"] });
  book = recordAnswer(book, q.key, "うまく言えない");
  assert.equal(filledMaterialUses(book).video.includes("ending"), false);
  assert.ok(book.askedQuestionIds.includes(q.key));
  const another = nextQuestion(book, { groups: ["keep"] });
  assert.notEqual(another.key, q.key);
  book = recordAnswer(book, another.key, "かぜ、じゃなくて、うまくきこえない", { sure: false });
  assert.equal(filledMaterialUses(book).video.includes("ending"), false);
  assert.equal(nextQuestion(empty(), { groups: ["keep"] }), null, "場面がないまま深掘りしない");
});

test("動画の言葉は区間付きの確認画面で確かめ、対話候補へ重ねない", () => {
  const book = addMaterial(empty(), reading());
  const exclude = QUESTION_MAP.filter((q) => q.key !== "speech_words").map((q) => q.key);
  assert.equal(nextQuestion(book, { exclude }), null);
  const withSound = addMaterial(book, reading({ id: "sound:1", kind: "sound", sure: false, uses: { video: ["sound"], self: [] } }));
  assert.equal(nextQuestion(withSound, { exclude }), null);
  assert.equal(nextQuestion(withSound, { exclude, mediaId: "another-media" }), null);
});

test("素材帳の読み戻しは、別の思い出・壊れた項目を拒み、古いデータは登録から始める", () => {
  const book = { ...addMaterial(empty(), reading()), pendingQuestion: { key: "photo", afterHistoryLength: 4, mediaId: "media-1" } };
  assert.deepEqual(parseMaterialBook(JSON.parse(JSON.stringify(book)), "fictional-memory"), book);
  assert.deepEqual(parseMaterialBook(book, "another", registration), createMaterialBook("another", registration));
  assert.equal(parseMaterialBook({ ...book, items: [null, {}, { ...reading(), sure: "true" }] }, "fictional-memory").items.length, 0);
  assert.equal(parseMaterialBook(null, "fictional-memory", registration).items.length, 4);
});
