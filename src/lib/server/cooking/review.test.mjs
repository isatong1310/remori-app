import { loader } from "../../../../scripts/sim-kizuki/runtime.mjs";
const loadShared = loader({});
const carriedModule = await loadShared("src/lib/server/cooking/carried.ts");
const quality = await loadShared('src/lib/server/cooking/quality.ts');
const wordReview = await loadShared("src/lib/word-review.ts");
const replyCheck = await loadShared("src/lib/server/cooking/reply-check.ts");
const questionMap = await loadShared("src/lib/server/cooking/question-map.ts");
const materialDialogue = await loadShared("src/lib/server/cooking/material-dialogue.ts");
const materialHonesty = await loadShared("src/lib/server/cooking/material-honesty.ts");
const wordMaterials = await loadShared("src/lib/server/cooking/word-materials.ts");
import * as editingApi from '../../../../video/edit-plan.mjs';
const editing = await loader({ '../../../../video/edit-plan.mjs': editingApi })('src/lib/server/cooking/editing.ts');
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SourceTextModule, SyntheticModule } from "node:vm";
import ts from "typescript";
import { z } from "zod";
import * as memoryLayers from "./memory-layers.ts";
import * as signals from "./signals.ts";

// 本物の処理を読み、AI・DB・認証の境界だけを差し替える。鍵・外部通信は使わない。
async function load(file, mocks) {
  mocks = { "./question-map": questionMap, "@/lib/server/cooking/material-dialogue": materialDialogue,
    "./material-store": { loadMaterialBook: async () => null },
    "@/lib/server/cooking/material-honesty": materialHonesty,
    "@/lib/server/cooking/word-materials": wordMaterials,
    "@/lib/server/cooking/editing": editing,
    "@/lib/server/cooking/material-store": { loadMaterialBook: async () => null, saveMaterialBook: async () => {} }, ...mocks };
  mocks = { '@/lib/server/cooking/quality': quality, "@/lib/word-review": wordReview, "./revisit": { claimRevisit: async () => null }, "./carried": carriedModule, "@/lib/server/cooking/carried": carriedModule, "@/lib/server/cooking/reply-check": replyCheck, "./hypothesis-note": { rebuildHypothesisNote: async () => null, loadHypothesisNote: async () => null }, "./memory-layers": memoryLayers, "../book-summary": { ensureBookSummary: async () => false }, ...mocks };
  const source = await readFile(new URL(file, import.meta.url), "utf8");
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
function database(resolve) {
  return { from(table) {
    const calls = {};
    const query = {};
    for (const method of ["select", "eq", "neq", "in", "not", "order", "limit", "lt", "lte", "gte", "update", "insert", "upsert", "single", "maybeSingle"]) {
      query[method] = (...args) => { calls[method] = args; return query; };
    }
    query.then = (yes, no) => Promise.resolve({ data: null, error: null, ...resolve(table, calls) }).then(yes, no);
    return query;
  } };
}
const colors = await load("./colors.ts", {});
const turn = await load("./turn.ts", { "./signals": signals, "./colors": colors });
const visualsModule = await load("./visuals.ts", { "./signals": signals, "./turn": turn, "./colors": colors });
// 素材と演出（touches）の1つ。使わない部品は空文字
const touch = (media, words, parts = {}) => ({ media, material: "感覚", words, color: "", pace: "", light: "", word: "", word_style: "", remori_line: "", remori_mood: "", ...parts });
const ct = (media, color, words) => touch(media, words, { color });
const tools = await load("./tools.ts", { "server-only": {}, zod: { z }, "./visuals": visualsModule });
const historyModule = await load("./history.ts", { "server-only": {}, "../clients": { supabase: {} }, "./turn": turn });
const { START_TEXT, isStartText } = historyModule;
const REACTION_PREFIX = "【反応】";
const baseCard = { summary: "雨の旅", best_moment: "", happening: "", expectation_gap: "", companions_side: "", notable: [], quotes: [], mood: { word: "", temperature: null }, confirmed_self: null, carry_answer: { said: "", leaning: "unclear" } };

test("1024_03：この旅のページは本人の言葉と確認済みの一文だけを返し、会話中はまとめを出さない", async () => {
  let status = "served";
  let remaining = 1800;
  const plan = { peak_media_id: "photo", quote: "", keep_quote: "また同じ友だちと歩きたい。", scenes: [{ media_id: "photo", caption: "青い海", said: false }] };
  const row = { hypothesis: "寄り道の案内係｜旅の仮説", reaction: "no", user_words: "みんなについていった。" };
  const page = await load("../page-content.ts", {
    "./remori": { remoriOpenSeconds: async () => remaining },
    "next/navigation": { redirect: () => { throw new Error("REMORIへ戻る"); } },
    "server-only": {}, "./clients": { supabase: database(table => ({ data: table === "recipes" ? { plan } : row })) },
    "./memories": { getMemory: async () => ({ id: "memory", status }), listMedia: async () => [], signedViewUrls: async () => new Map(), latestVideo: async () => null, savedQuote: async () => null },
    "./cooking/history": { chatItems: async () => [] },
  });
  let result = await page.ownerPageContent("page", "owner");
  assert.equal(result.summary.peakWords, "", "写真メモを本人の言葉にしない");
  plan.scenes[0] = { media_id: "photo", caption: "急がなくてよかった。", said: true };
  result = await page.ownerPageContent("page", "owner");
  assert.equal(result.summary.peakWords, "急がなくてよかった。");
  assert.equal(result.summary.keep, plan.keep_quote);
  assert.equal(result.summary.self.words, row.user_words);
  assert.equal(result.summary.self.reaction, "no");
  plan.quote = "夕日がきれいだった。";
  assert.equal((await page.ownerPageContent("page", "owner")).summary.peakWords, plan.quote);
  status = "cooking";
  assert.equal((await page.ownerPageContent("page", "owner")).summary, null);
  remaining = 0;
  await assert.rejects(page.ownerPageContent("page", "owner"), /REMORIへ戻る/);
});
async function memoryNote({ history = [], resolve = () => ({}), draft = baseCard, carried = [], rebuild = async () => null } = {}) {
  const requests = [];
  let schema;
  const loaded = await load("./memory-note.ts", {
    "./hypothesis-note": { rebuildHypothesisNote: rebuild },
    "server-only": {}, "@anthropic-ai/sdk/helpers/zod": { zodOutputFormat: (value) => { schema = value; return {}; } }, zod: { z },
    "../clients": { supabase: database(resolve), MODELS: { tripCard: "mock", ownerNote: "mock" }, anthropic: { messages: { parse: async (input) => { requests.push(input); return { parsed_output: draft }; } } } },
    "../usage": { logUsage: async () => {} }, "../memories": { MEMORY_COLUMNS: "id" }, "../log": { logError: () => {} },
    "./history": { loadHistory: async () => history, isStartText, REACTION_PREFIX }, "./signals": signals,
    "@/lib/trip": { COMPANION_LABELS: {} },
    // たとえ話で持ってきた問いへの答え（2026-10-22・kizuki）
    "../kizuki/talk": { saveCarriedAnswer: async (...args) => { carried.push(["save", ...args]); }, releaseCarriedQuestion: async (...args) => { carried.push(["release", ...args]); } }, "./turn": turn,
  });
  return { loaded, requests, schema: () => schema };
}

test("1029_06：新旧の開始合図を会話表示・本人の発言・記録カードの材料に混ぜず、元の履歴は変えない", async () => {
  const legacy = "【開始】ユーザーが本のページにタッチして、振り返りをはじめました。";
  const words = "REMORIにさわって、あの海を思い出した。";
  for (const start of [legacy, START_TEXT]) {
    for (const content of [start, [{ type: "text", text: start }]]) {
      const history = [{ role: "user", content }, { role: "user", content: words }, { role: "assistant", content: [{ type: "text", text: "どんな海だった？" }] }];
      const original = structuredClone(history);
      const resolve = table => ({ data: table === "conversation_messages" ? history : table === "memories" ? { session_plan: null } : [] });
      const display = await load("./history.ts", { "server-only": {}, "../clients": { supabase: database(resolve) }, "./turn": turn });
      assert.deepEqual(await display.chatItems("memory"), [{ kind: "me", text: words }, { kind: "memoreat", text: "どんな海だった？" }]);
      const reader = await memoryNote({ history, resolve });
      assert.deepEqual(reader.loaded.userUtterances(history), [words]);
      await reader.loaded.buildTripCard({ id: "memory", owner_id: "owner" });
      assert.doesNotMatch(reader.requests[0].messages[0].content, /【開始】/);
      assert.ok(reader.requests[0].messages[0].content.includes(words));
      assert.deepEqual(history, original);
    }
  }
});

test("終了構成：重複・存在しない場面を除き、選んだ10素材と山場を残す", () => {
  const media = Array.from({ length: 10 }, (_, i) => ({ id: `m${i + 1}`, kind: i === 9 ? "video" : "photo" }));
  const selected = turn.finishScenes({ scenes: [1, 2, 2, 3, 4, 5, 6, 7, 8, 9, 999].map((media) => ({ media, caption: `${media}` })), peak_media: 10 }, media);
  assert.deepEqual(selected.scenes.map((s) => s.media_id), media.map(m => m.id));
  assert.equal(selected.scenes.at(-1).kind, "video");
  assert.equal(turn.finishScenes({ scenes: [{ media: 999, caption: "" }], peak_media: 10 }, media).scenes.length, 10);
  assert.equal(turn.finishScenes({ scenes: [], peak_media: 999 }, media).peak_media_id, null);
  assert.equal(turn.finishQuote("作った言葉", ["海", "うん"]), "");
  assert.equal(turn.finishQuote("作った言葉", ["雨で困った。"]), "雨で困った。");
});

test("語りの背骨（第3版）：一言は、その写真に向けた本人の一文まるごとか、その写真の写真メモの言葉だけ。切り取り・ほかの写真・つなげた言葉・言い直し・伝聞は出さない", () => {
  const ask = (n, text) => ({ role: "assistant", content: [{ type: "text", text: `[[photo:${n}]] ${text}` }] });
  const plain = (text) => ({ role: "assistant", content: [{ type: "text", text }] });
  const me = (text) => ({ role: "user", content: text });
  const words = turn.photoReplies([
    me("開始"),
    ask(1, "行く前は、どんな旅になると思ってた？"), me("正直、温泉に入るだけのつもりだった。"),
    ask(2, "この日は？"), me("雨で全部くずれた。でも逆に笑えた"),
    plain("笑えたのは、なんでだろう？"), me("楽しいって感じでもないけど、みんなでいたから"),
    plain("いちばん残したい1枚は？ [[pick]]"), me("[[photo:4]] 水の色がやばかった"),
    ask(5, "これは？"), me("「最高だった！」って友達は言ってたけど、私は違う。"),
    ask(6, "山は？"), me("あ、違うよ、海で見た夕日のこと。夕日が心に残った。"),
    ask(7, "夜は？"), me("夕日が心に残った。"), me("さっきのは海の話。"),
    ask(8, "帰り道は？"), me("釣りじゃなくて、みんなと笑えたのがよかった。"),
    ask(9, "朝は？"), me("怖かったけど楽しかった。"),
    ask(10, "雪は？"), me("寒かったけどまた行きたい。"),
    // 同じ写真をもう一度見せて深く聞いたあとの言い直し
    ask(11, "この橋は？"), me("夕日がきれいだった。"), ask(11, "もう少し聞かせて"), me("いや、海の話だよ"),
    // 写真メモ（海辺）を本人が言い直した
    ask(12, "海辺の3人？"), me("海じゃなくて湖だよ"),
    // かぎかっこのない伝聞
    ask(13, "ゴールは？"), me("最高だった！って友達が言ってた。自分は疲れた。"),
    // 写真が切り替わったあとの「さっきの〜」の言い直し（ひとつ前の写真14も迷う写真）
    ask(14, "橋は？"), me("夕日がきれいだった。"), ask(15, "次は？"), me("さっきのは橋じゃなくて海で見た夕日だよ"),
    // 言い直しの言葉なしに、写真メモと食い違う返事（話した写真には、メモの言葉を使わない）
    ask(16, "海辺で何してた？"), me("ここは湖だよ"),
  ]);
  assert.deepEqual(words.said.get(1), ["正直、温泉に入るだけのつもりだった。"]);
  assert.deepEqual(words.said.get(2), ["雨で全部くずれた。でも逆に笑えた"], "写真を置かない深掘りの返事は、写真の言葉にしない");
  assert.deepEqual(words.said.get(4), ["水の色がやばかった"], "本人が選んだ写真の言葉");
  for (const n of [6, 7, 11, 12]) assert.ok(words.doubtful.has(n), `写真${n}は言い直しの気配があるので迷う写真`);
  assert.ok(!words.doubtful.has(8), "「釣りじゃなくて、みんなと笑えたのがよかった」は比べる言い方で、言い直しではない（10/18 通し確認）");
  const memos = ["露天風呂の湯けむり", "雨の駐車場で傘をさす3人", "傘の下の3人", "川の水が青く光っている", "", "", "", "", "", "", "橋の上の夕日", "海辺に立つ3人", "", "", "", "海辺の3人"];
  const check = (caption, n) => turn.checkCaption(caption, n, words, memos[n - 1]);
  assert.deepEqual(check("「雨で全部くずれた」", 2), { caption: "雨で全部くずれた", said: true }, "その写真に向けた一文まるごと");
  assert.deepEqual(check("楽しいって感じでもない", 2), { caption: "", said: false }, "結び付かない返事の切り取りは出さない");
  assert.deepEqual(check("最高だった", 5), { caption: "", said: false }, "人の言葉の引用を本人の言葉にしない");
  assert.deepEqual(check("雨で全部くずれた水の色がやばかった", 2), { caption: "", said: false }, "別々の返事をつないだ言葉は出さない");
  assert.deepEqual(check("夕日が心に残った", 7), { caption: "", said: false }, "あとで言い直された言葉は出さない");
  assert.deepEqual(check("怖かった、寒かった", 9), { caption: "", said: false }, "かけらをつないだ言葉は、写真メモにも無いので出ない");
  assert.deepEqual(check("夕日がきれいだった", 11), { caption: "", said: false }, "同じ写真をもう一度見せたあとの言い直しも見る");
  assert.deepEqual(check("橋の上の夕日", 11), { caption: "", said: false }, "迷う写真は写真メモの言葉も使わない");
  assert.deepEqual(check("海辺に立つ3人", 12), { caption: "", said: false }, "本人が言い直した写真のメモは使わない");
  assert.deepEqual(check("最高だった", 13), { caption: "", said: false }, "かぎかっこのない伝聞も本人の言葉にしない");
  assert.deepEqual(check("自分は疲れた", 13), { caption: "自分は疲れた", said: true }, "伝聞のあとの本人の文は使える");
  assert.deepEqual(check("傘をさす3人", 2), { caption: "", said: false }, "本人が話した写真には、写真メモの言葉を使わない");
  assert.deepEqual(check("傘の下の3人", 3), { caption: "傘の下の3人", said: false }, "本人が話していない写真は、写真メモにそのままある言葉を出す");
  assert.deepEqual(check("傘の中の3人", 3), { caption: "", said: false }, "写真メモの言い換えは出さない");
  assert.ok(words.doubtful.has(14), "「さっきの〜」の言い直しは、ひとつ前の写真も迷う写真にする");
  assert.deepEqual(check("夕日がきれいだった", 14), { caption: "", said: false });
  assert.deepEqual(check("海辺の3人", 16), { caption: "", said: false }, "「ここは湖だよ」の写真に、メモの「海辺」を出さない");

  const media = Array.from({ length: 13 }, (_, i) => ({ id: `m${i + 1}`, kind: "photo" }));
  const picked = turn.finishScenes({
    peak_media: 4,
    scenes: [
      { media: 1, caption: "正直、温泉に入るだけのつもりだった", beat: "before" },
      { media: 2, caption: "雨で全部くずれた", beat: "turn" },
      { media: 3, caption: "傘の下の3人", beat: "turn" },
      { media: 4, caption: "水の色がやばかった", beat: "turn" },
      { media: 5, caption: "川辺", beat: "before" },
    ],
  }, media, words, memos);
  assert.deepEqual(picked.scenes.filter(s => ["m1", "m2", "m3", "m4", "m5"].includes(s.media_id)).map((s) => [s.media_id, s.beat, s.said, s.caption]), [
    ["m1", "before", true, "正直、温泉に入るだけのつもりだった"],
    ["m2", "turn", true, "雨で全部くずれた"],
    ["m3", "moment", false, "傘の下の3人"], // 話していない写真は写真メモの言葉。本人の言葉でなければ「でも、」にしない
    ["m5", "moment", false, ""], // 「行く前は、」は最初の場面だけ
    ["m4", "moment", true, "水の色がやばかった"], // 山場は最後・役なし
  ]);
  // 最初の場面の「でも、」は前の話がないので付けない。本人の言葉がない before も付けない
  const first = turn.finishScenes({ scenes: [{ media: 2, caption: "雨で全部くずれた", beat: "turn" }, { media: 1, caption: "川", beat: "before" }] }, media, words, memos);
  assert.ok(first.scenes.every((s) => s.beat === "moment"));

  // 山場の本人の言葉・おわりの残したい理由も、引用と伝聞を除いた本人の言葉だけと照合する
  const own = turn.ownWords(["最高だった！また行きたい！って友達が言ってた。自分は疲れた。", "「楽しかった」って言われたけど、私は帰りたかった。", "ずっと覚えておきたいのは、あの静けさなんだ。"]);
  // 見つからないときは、今までどおり本人のいちばん長い一文に戻る（伝聞・人の言葉には戻らない）
  assert.ok(!turn.finishQuote("最高だった！", own).includes("最高だった"), "伝聞を本人の言葉にしない");
  // かっこの中だけを本人の言葉にしない。かっこをふくむ本人の一文まるごとなら、本人が言ったとおりなので使える（10/18 通し確認のあと）
  assert.equal(turn.finishQuote("楽しかった", own), "「楽しかった」って言われたけど、私は帰りたかった。");
  assert.equal(turn.finishQuote("自分は疲れた。", own), "自分は疲れた。");
  assert.equal(turn.finishWords({ keep_quote: "ずっと覚えておきたいのは、あの静けさなんだ。", scenes: [] }, "", own).keep_quote, "ずっと覚えておきたいのは、あの静けさなんだ。");
  // 引用を除いた切れはしを本人の一文にしない（9回目の確かめ）。かっこをふくむ文は、元のままの一文まるごとだけ
  const only = turn.ownWords(["「楽しかった」とは思わなかった。"]);
  assert.deepEqual(only, ["「楽しかった」とは思わなかった。"]);
  assert.equal(turn.finishQuote("とは思わなかった", only), "「楽しかった」とは思わなかった。", "切れはしではなく、一文まるごと（打ち消しを落とさない）");
  assert.deepEqual(turn.ownWords(["最高だった！って友達が言ってた。自分は疲れた。"]), ["自分は疲れた。"], "伝聞の文だけ外し、残りは元のまま");
  // かっこの中で文が切れているとき（何文かの引用）、引用の中の文・引用をまたぐ文は使わない
  assert.deepEqual(turn.ownWords(["「楽しかった。本当に最高だった。また来たい」って言ってた。自分は疲れた。"]), ["自分は疲れた。"]);
  assert.deepEqual(turn.ownWords(["店の人が「雨の日はここ"]), [], "閉じていないかっこも、返事の終わりまで引用");
});

test("通し確認（10/18）のあと：ふつうの「の話」「のこと」は言い直しにしない。写真を見せる前に話した場面は、REMORIが同じ言葉で写真を見せ、本人が言い直さなければその写真の言葉", () => {
  const ask = (n, text) => ({ role: "assistant", content: [{ type: "text", text: `[[photo:${n}]] ${text}` }] });
  const plain = (text) => ({ role: "assistant", content: [{ type: "text", text }] });
  const me = (text) => ({ role: "user", content: text });
  const memos = ["車の中で笑う3人", "帰りの電車", "", "緑の木々と、透きとおった水色の川", "雲ひとつない青い空", "夕焼けの草原", "", "焼肉店の4人"];
  const words = turn.photoReplies([
    me("開始"),
    ask(1, "何の話で盛り上がってたの？"), me("たぶん部活の話だったかな"),
    ask(2, "帰りの電車では？"), me("今日のこと"),
    plain("誰かにひとつだけ話すなら、どの場面？"), me("川がめちゃくちゃ水色できれいだったことかな"),
    ask(4, "あの川の水色、きれいだったんだね。いちばん残したい1枚は？"), me("[[photo:1]]"),
    plain("寝る前は？"), me("枕投げしてた"),
    ask(8, "帰りの焼肉は？"), me("おいしかった"),
    plain("ほかに覚えてる場面は？"), me("夕日がすごかった"),
    ask(6, "この夕日、すごかったんだね"), me("いや、それは朝の写真だよ"),
  ], memos);
  assert.ok(!words.doubtful.has(1) && !words.doubtful.has(2), "部活の話・今日のことは言い直しではない");
  assert.deepEqual(words.said.get(1), ["たぶん部活の話だったかな"]);
  assert.ok(words.said.get(4)?.includes("川がめちゃくちゃ水色できれいだったことかな"), "REMORIが「水色」を受けて川の写真を見せ、本人が言い直さなかった");
  assert.deepEqual(words.said.get(8), ["おいしかった"], "別の話題に移って写真を見せただけなら、前の返事（枕投げ）を結びつけない");
  assert.ok(!words.said.get(6)?.includes("夕日がすごかった"), "本人が言い直したら結びつけない");
  assert.ok(words.doubtful.has(6));
  // REMORIが同じ言葉を使っても、本人の言葉がその写真のメモと重ならなければ結びつけない（Codexの例：川の水色の話のあとに空の写真）
  const sky = turn.photoReplies([
    me("開始"), plain("どの場面を話す？"), me("川が水色できれいだった"), ask(5, "空も水色だったね。誰といた？"), me("ゆうと"),
  ], memos);
  assert.ok(!sky.said.get(5)?.includes("川が水色できれいだった"), "空の写真に川の言葉を付けない");
  // Codexの2回目：川のメモに「水色」がなく、空のメモに「水色」があっても、色の言葉では結びつけない（出てきたもの＝川で見る）
  const memos2 = ["", "", "", "木々に囲まれた川", "水色の空と白い雲"];
  const sky2 = turn.photoReplies([me("開始"), plain("どの場面？"), me("川が水色できれいだった"), ask(5, "空も水色だったね。誰といた？"), me("ゆうと")], memos2);
  assert.ok(!sky2.said.get(5)?.includes("川が水色できれいだった"), "空の写真に川の言葉を付けない");
  assert.deepEqual(visualsModule.finishVisuals({ touches: [ct(5, "mizuiro", "水色")] }, ["a", "b", "c", "d", "e"].map((id) => ({ id, kind: "photo" })), [me("開始"), plain("どの場面？"), me("川が水色できれいだった"), ask(5, "空も水色だったね。誰といた？"), me("ゆうと")], [], memos2).color_scenes, [], "空に水色の演出を付けない");
  const river2 = turn.photoReplies([me("開始"), plain("どの場面？"), me("川が水色できれいだった"), ask(4, "この川の水色だね。誰といた？"), me("ゆうと")], memos2);
  assert.ok(river2.said.get(4)?.includes("川が水色できれいだった"), "川の写真には結びつく");
  // Codexの3回目：「海」の話を「雲海」の写真に結びつけない（漢字のひと続きをまるごとの言葉として比べる）
  const memos3 = ["", "", "", "砂浜に寄せる波", "山から見下ろす雲海"];
  const cloud = turn.photoReplies([me("開始"), plain("どの場面？"), me("海が水色できれいだった"), ask(5, "雲海も水色だったね。誰といた？"), me("ゆうと")], memos3);
  assert.ok(!cloud.said.get(5)?.includes("海が水色できれいだった"), "雲海の写真に海の言葉を付けない");
  // 「川の水のこと？」への「いや、海だよ」は言い直し
  assert.ok(turn.photoReplies([me("開始"), ask(4, "この川？"), me("水色できれいだった"), plain("川の水のこと？"), me("いや、海だよ")]).doubtful.has(4));
  const tie = turn.photoReplies([me("開始"), plain("どの場面？"), me("水色がきれいだった"), ask(4, "この水色だね")], ["", "", "", "水色の川", "水色の空"]);
  assert.equal(tie.said.get(4), undefined, "色の言葉だけでは結びつけない（出てきたものがない）");
  // 川の写真が2枚あるとき（どちらのメモにも「川」）、REMORIが見せたほうに結びつける（10/18 通し確認）
  // （Codexの見直し：本人が確かめていないのに付けない）→ 本人の次の返事が、同じもの（川）の話を続けたときだけ
  const rivers = ["", "", "川べりの短い動画", "木々と水色の川"];
  const unconfirmed = turn.photoReplies([me("開始"), plain("どの場面？"), me("川が水色できれいだった"), ask(4, "この川の水色だね"), me("ゆうと")], rivers);
  assert.ok(!unconfirmed.said.get(4)?.includes("川が水色できれいだった"), "「ゆうと」だけでは確かめたことにならない");
  const twoRivers = turn.photoReplies([me("開始"), plain("どの場面？"), me("川が水色できれいだった"), ask(4, "この川の水色だね"), me("そう、この川の色すごかった")], rivers);
  assert.ok(twoRivers.said.get(4)?.includes("川が水色できれいだった"));
  const other = turn.photoReplies([me("開始"), plain("どの場面？"), me("川が水色できれいだった"), ask(4, "この川の水色だね"), me("水色の川はもう一枚のほうだよ")], rivers);
  assert.ok(!other.said.get(4)?.includes("川が水色できれいだった"), "「もう一枚のほう」は言い直し（Codexの見直し2回目）");
  const noYes = turn.photoReplies([me("開始"), plain("どの場面？"), me("川が水色できれいだった"), ask(4, "この川の水色だね"), me("川の色すごかった")], rivers);
  assert.ok(!noYes.said.get(4)?.includes("川が水色できれいだった"), "同じくらい重なる写真は、「そう」「うん」などで認めたときだけ");
  // 言い直し：「あ、違った」は言い直し。「思ってたのと違った」「全然違った」は比べる言い方
  assert.ok(turn.photoReplies([me("開始"), ask(4, "この川？"), me("水色できれいだった"), me("あ、違った。海の話だった")]).doubtful.has(4));
  assert.ok(!turn.photoReplies([me("開始"), ask(4, "どうだった？"), me("思ってたのと違った。もっと静かだと思ってた")]).doubtful.has(4));
  assert.ok(turn.photoReplies([me("開始"), ask(4, "この川？"), me("それ違うよ")]).doubtful.has(4));
  // 問いへの「いや、」は答え。言い直しは「いや、〜の話」「ううん、〜の写真」のときだけ（10/18 通し確認）
  assert.ok(!turn.photoReplies([me("開始"), ask(4, "前にも来てた？"), me("いや、前来たときは気づかなかったかな")]).doubtful.has(4));
  assert.ok(turn.photoReplies([me("開始"), ask(4, "この川？"), me("ううん、それは朝の写真")]).doubtful.has(4));
  assert.equal(turn.withoutLink("うーん、たぶん「満たされる自分がいたんだよ」ってことかな。"), "たぶん「満たされる自分がいたんだよ」ってことかな。");
  // 半角の引用符の中の文も、本人の言葉にしない
  assert.deepEqual(turn.ownWords(['ゆうとが"楽しかった。本当に最高だった。また来たい"って言った。自分は疲れた。']), ["自分は疲れた。"]);
  assert.equal(turn.withoutLink("それにしても、あの景色は忘れられない"), "それにしても、あの景色は忘れられない", "「それに、」のときだけ外す");
  const contrast = turn.photoReplies([me("開始"), ask(5, "これを残したいのは？"), me("素の感じが写ってるから。誰かに見せるやつじゃなくて、自分で持っときたい")]);
  assert.ok(!contrast.doubtful.has(5), "比べる言い方の「じゃなくて」は言い直しではない");
  assert.ok(turn.photoReplies([me("開始"), ask(12, "海辺？"), me("海じゃなくて湖だよ")]).doubtful.has(12));
  // 場面の一言が、おわりの一文・本人の言葉の場面と同じ話なら、場面の一言を出さない
  const scenes = [{ media_id: "m5", caption: "素の感じが写ってるから", said: true, beat: "turn" }, { media_id: "m6", caption: "朝の川原", said: false, beat: "moment" }];
  assert.deepEqual(turn.withoutRepeats(scenes, "", "素の感じが写ってるから。誰かに見せるやつじゃなくて、自分で持っときたい").map((s) => [s.caption, s.said, s.beat]), [["", false, "moment"], ["朝の川原", false, "moment"]]);
  assert.equal(turn.withoutRepeats(scenes, "", "素の感じが写ってるから", new Set(["m5"]))[0].caption, "素の感じが写ってるから", "覚えている色の場面は、色を語った一言を残す");
  // おわりの一文：頭の「でも」だけを外す（理由をつなぐ「だから」は外さない）
  const said = ["場面が少ないのはあるかも。でもこの4人だと、説明しなくても同じとこで笑えるんだよね"];
  assert.equal(turn.finishWords({ keep_quote: "この4人だと、説明しなくても同じとこで笑えるんだよね" }, "", said).keep_quote, "この4人だと、説明しなくても同じとこで笑えるんだよね");
  assert.equal(turn.finishWords({ keep_quote: "だから残したい" }, "", ["だから残したいと思った"]).keep_quote, "");
  assert.equal(turn.withoutLink("でもさ、楽しかった"), "楽しかった");
  assert.equal(turn.withoutLink("あとで食べた"), "あとで食べた", "「あと、」のときだけ外す");
});

test("動画のおわりの本人の一文：そのまま言った文だけ。近い文・短い選択・重複に置きかえない", () => {
  const said = [
    "ひとことで言うと、ゆるゆるの旅か",
    "やっぱり2日目かな。予定を捨てたのに、それがいちばんよかった",
    "うーん、忘れたくないなあ。誰かに合わせなくても、ちゃんと楽しいんだよって、未来の自分に言いたいかも。",
    "みおのほう",
  ];
  const keep = "誰かに合わせなくても、ちゃんと楽しいんだよって、未来の自分に言いたいかも。";
  const quote = "予定を捨てたのに、それがいちばんよかった";
  // そのまま・一部だけ（一文全体に広げる）
  assert.deepEqual(turn.finishWords({ keep_quote: keep }, "", said), { keep_quote: keep });
  assert.equal(turn.finishWords({ keep_quote: "未来の自分に言いたいかも" }, "", said).keep_quote, keep);
  // 言いかえ・つなげた文・本人が言っていない文は使わない（近い文にも置きかえない）
  assert.equal(turn.finishWords({ keep_quote: "誰かに合わせなくても楽しいと、未来の自分に伝えたい。" }, "", said).keep_quote, "");
  // 1つの発言で続けて言った2文は、その2文全体（途中で切らない）
  assert.equal(turn.finishWords({ keep_quote: "忘れたくないなあ。誰かに合わせなくても" }, "", said).keep_quote, `うーん、忘れたくないなあ。${keep}`);
  // 選んだだけの短い答えは理由の言葉にしない（社長の試し 10/15 の「かっこいいから」も）
  assert.equal(turn.finishWords({ keep_quote: "みおのほう" }, "", said).keep_quote, "");
  assert.equal(turn.finishWords({ keep_quote: "かっこいいから" }, "", ["かっこいいから"]).keep_quote, "");
  // 本人の言葉の場面と同じ文は、おわりに出さない
  assert.equal(turn.finishWords({ keep_quote: quote }, quote, said).keep_quote, "");
  // 古い会話の再開などで来ないとき
  assert.deepEqual(turn.finishWords({}, quote, said), { keep_quote: "" });
  assert.equal(turn.talkedOn(new Date("2026-10-15T16:30:00Z")), "2026-10-16");
});

test("質問と締めの合図は1つだけ。短い答えを十分な材料だと決めつけない", () => {
  const history = Array.from({ length: 7 }, () => ({ role: "user", content: "海" }));
  assert.equal(turn.canProposeInsight(history), false, '同じ短い答えを繰り返しても異なる原文二つにはならない');
  assert.equal(turn.canProposeInsight([{ role: 'user', content: START_TEXT }, ...history.slice(0, -2), { role: 'user', content: '風の音を覚えていたい。' }]), false, '開始の合図を二つ目の本人の原文にしない');
  assert.equal(turn.materialTurnPhase([...history, { role: 'user', content: '分からない' }]).phase, 'finish');
  const grounded = [...history.slice(0, -2), { role: 'user', content: '風車の方へ歩いた。' }, { role: 'user', content: '風の音を覚えていたい。' }];
  assert.match(turn.turnGuide(grounded, []), /本人の異なる原文を読み返し.*何が不足するか/);
  assert.doesNotMatch(turn.turnGuide(history, ["海", "うん"]), /答え方のめやす|十分/);
  const proposed = { role: "assistant", content: [{ type: "tool_use", name: "propose_insight" }] };
  assert.equal(turn.turnGuide([...history, proposed], ["海", "うん"]), null);
  assert.match(turn.turnGuide([...history, proposed, ...history.slice(0, 3)], ["海", "うん"]), /finish_cooking/);
  const late = [...history, proposed, ...history.slice(0, 2)];
  assert.equal(turn.turnGuide([...late, { role: "user", content: [{ type: "tool_result", content: "【反応】違うかな" }] }], ["海", "うん"]), null);
  assert.match(turn.turnGuide([...late, { role: "user", content: "【反応】ちょっと違うかも\nみんなに任せた" }], ["海", "うん", "みんなに任せた"]), /finish_cooking/);
});

test("そろそろ結ぶ：終了ボタンにも最後の理由を要求せず結ぶ。操作文は本人の言葉には数えない", async () => {
  const talk = [{ role: "user", content: "海" }, { role: "assistant", content: "どうだった？" }, { role: "user", content: "楽しかった" }, { role: "assistant", content: "どんなところが？" }];
  const wrap = { role: "user", content: turn.WRAP_TEXT };
  assert.equal(turn.materialTurnPhase([...talk, wrap]).phase, 'finish');
  assert.match(turn.turnGuide([...talk, wrap], ["海", "楽しかった"]), /追加の問いや仮説は作らず/);
  assert.match(turn.turnGuide([...talk, wrap, { role: "assistant", content: "残したい理由は？" }, { role: "user", content: "また行きたいから" }], ["海"]), /finish_cooking/);
  const proposed = { role: "assistant", content: [{ type: "tool_use", name: "propose_insight" }] };
  assert.match(turn.turnGuide([...talk, wrap, proposed, { role: "user", content: [{ type: "tool_result", content: "【反応】合ってる！" }] }], ["海"]), /finish_cooking/);
  // 「ちょっと違う」の言い直しを待っている間は、押していても締めない
  assert.equal(turn.turnGuide([...talk, wrap, proposed, { role: "user", content: [{ type: "tool_result", content: "【反応】違うかな" }] }], ["海"]), null);
  // tool_result で届いても同じ
  assert.match(turn.turnGuide([...talk, { role: "user", content: [{ type: "tool_result", content: turn.WRAP_TEXT }] }], ["海"]), /追加の問いや仮説は作らず/);
  const note = await memoryNote({ history: [...talk, wrap] });
  assert.deepEqual(note.loaded.userUtterances([...talk, wrap]), ["海", "楽しかった"]);
});

test("本人の発言：開始・反応ボタン・重複tool_resultを引用や答え方に数えない", async () => {
  const { loaded } = await memoryNote();
  assert.deepEqual(loaded.userUtterances([
    { role: "user", content: START_TEXT },
    { role: "assistant", content: "海だね" },
    { role: "user", content: `${REACTION_PREFIX}合ってる！` },
    { role: "user", content: [
      { type: "tool_result", content: `${REACTION_PREFIX}ちょっと違うかも\n雨で困った。` },
      { type: "tool_result", content: `${REACTION_PREFIX}ちょっと違うかも\n雨で困った。` },
    ] },
  ]), ["雨で困った。"]);
  assert.doesNotMatch(loaded.confirmedSelfText({ confirmed_self: { reaction: "no", label: "段取り番長", own_words: "みんなに任せた" } }), /段取り番長/);
});

test("台本がない旅のカード：1回の呼出し、未知の温度、原文の引用、効いた問いなし", async () => {
  let saved;
  const draft = { ...baseCard, keep_reason: "楽しかったわけじゃない。", quotes: ["楽しかった", "楽しかった"], axes: Object.fromEntries(signals.AXIS_KEYS.map((k) => [k, signals.UNKNOWN])), effective_question: "photo" };
  const reader = await memoryNote({
    history: [{ role: "user", content: "楽しかったわけじゃない。" }], draft,
    resolve(table, calls) {
      if (table === "insights") return { data: [] };
      if (table === "memories") return { data: { session_plan: null } };
      if (table === "trip_cards") saved = calls.upsert[0].card;
      return {};
    },
  });
  await reader.loaded.buildTripCard({ id: "current", owner_id: "owner" });
  assert.equal(reader.requests.length, 1);
  assert.match(reader.requests[0].messages[0].content, /台本の問い[\s\S]*（なし）/);
  assert.deepEqual(saved.quotes, ["楽しかったわけじゃない。"]);
  assert.equal(saved.keep_reason, draft.keep_reason, "mainで追加された残したい理由を保持する");
  assert.equal(saved.effective_question, "");
  assert.equal(saved.answer_style, null);
  assert.equal(reader.schema().safeParse(draft).success, true);
  assert.equal(reader.schema().safeParse({ ...draft, mood: { word: "", temperature: 6 } }).success, false);
});

test("たとえ話で持ってきた問い：台本にあれば答えを聞き取り、本人の発言にそのままある一文だけを残す。本人の言葉で答えが残らなければ「答えた」にせず、次の旅でもう一度聞く（10/22 Codexの通しの確認②）。カードには入れない", async () => {
  for (const [said, expected] of [["次は、決めずに行くほうがいいかも。", ["save", "q1", "current", "次は、決めずに行くほうがいいかも。", "b"]], ["まかせたい", ["release", "q1", "current"]]]) {
    let saved;
    const carried = [];
    const draft = { ...baseCard, carry_answer: { said, leaning: "b" } };
    const reader = await memoryNote({
      history: [{ role: "assistant", content: "「決めておく」と「まかせる」、どっちを大事にしたい？" }, { role: "user", content: "次は、決めずに行くほうがいいかも。" }], draft, carried,
      resolve(table, calls) {
        if (table === "insights") return { data: [] };
        if (table === "memories") return { data: { session_plan: { opening: { key: "photo", text: "" }, questions: [], carry: { id: "q1", question: "「決めておく」と「まかせる」、どっちを大事にしたい？", sides: ["決めておく", "まかせる"] } } } };
        if (table === "trip_cards") saved = calls.upsert[0].card;
        return {};
      },
    });
    await reader.loaded.buildTripCard({ id: "current", owner_id: "owner" });
    assert.match(reader.requests[0].messages[0].content, /持ってきた問い[\s\S]*A＝「決めておく」、B＝「まかせる」/);
    assert.deepEqual(carried, [expected]);
    assert.equal(saved.carry_answer, undefined, "答えはカードに入れない（別の表に残す）");
  }
});

test("古いカード・全軸未知：根拠がなければ前の旅との違いを作らず、保存した台本を再利用する", async () => {
  for (const card of [baseCard, { ...baseCard, mood: { word: "わからない", temperature: null }, axes: Object.fromEntries(signals.AXIS_KEYS.map((k) => [k, signals.UNKNOWN])) }]) {
    let stored = null;
    let saves = 0;
    const prev = { id: "old", title: "前の旅", start_date: null, end_date: null };
    const loaded = await load("./session-plan.ts", {
      "server-only": {}, "./signals": signals, "@/lib/trip": { COMPANION_LABELS: {}, tripDays: () => 1 },
      "./past": { DONE_STATUSES: ["served"], pickNeighbor: () => ({ trip: prev, before: true }) },
      "../kizuki/talk": { claimCarriedQuestion: async () => null }, "../log": { logError: () => {} },
      "../clients": { supabase: database((table, calls) => {
        if (table === "owner_notes") return { data: null };
        if (table === "trip_cards") return { data: [{ memory_id: "old", card }] };
        if (table === "revisits") return { data: [] };
        if (calls.update) { stored = calls.update[0].session_plan; saves++; return {}; }
        if (calls.single) return { data: { session_plan: stored } };
        if (calls.not) return { data: [] };
        return { data: [prev] };
      }) },
    });
    const plan = await loaded.sessionPlanFor({ id: "now", owner_id: "owner" });
    assert.equal(plan.connection, null);
    assert.equal(plan.questions.length, 2);
    assert.ok(plan.keep?.key, "新しい台本には残したい理由の問いを含む");
    assert.doesNotThrow(() => loaded.sessionPlanText({ ...plan, keep: undefined }), "keepのない古い台本でも読める");
    assert.notEqual(plan.questions[0].key, plan.questions[1].key);
    assert.deepEqual(await loaded.sessionPlanFor({ id: "now", owner_id: "owner" }), plan);
    assert.equal(saves, 1);
    assert.ok(loaded.sessionPlanText(plan).length > 0);
  }
});

const finish = { title: "旅", scenes: [{ media: 1, caption: "海" }], quote: "海が好き。", insight_label: "海好き", insight_sentence: "海を見ていた。" };
async function chat({ text = "", closing, invalid = false, stop = "tool_use", replyContent, prior, replies, wordReviewVersion, materialBook = null, userText = "今日はここまでにしたい。", input, liveHistory = false, latestInsight }) {
  const writes = [];
  const saved = [];
  const requests = [];
  const body = { ...finish, ...(closing === undefined ? {} : { closing }) };
  if (invalid) body.scenes = [];
  const texts = Array.isArray(text) ? text : text ? [text] : [];
  const content = replyContent ?? [...texts.map((text) => ({ type: "text", text, citations: null })), { type: "tool_use", id: "finish", name: "finish_cooking", input: body }];
  const history = structuredClone(prior ?? [{ role: "assistant", content: "[[keep]]何を残しておきたい？" }, { role: "user", content: "海が好き。" }]);
  const latestProposal = history.flatMap(message => message.role === 'assistant' && Array.isArray(message.content) ? message.content : []).filter(block => block.type === 'tool_use' && block.name === 'propose_insight').at(-1);
  const latestCard = latestInsight === undefined && latestProposal ? { id: input?.insightId ?? 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', hypothesis: `${latestProposal.input.label}｜${latestProposal.input.sentence}｜${latestProposal.input.inner}` } : latestInsight;
  const { loaded: note } = await memoryNote();
  const route = await load("../../../app/api/p/[pageId]/chat/route.ts", {
    "next/server": { after: () => {} }, zod: { z },
    // 「話す → 結ぶ」へ進める更新は、この旅を1件返す（先に進めた1回だけが動画を注文する）
    "@/lib/server/clients": { MODEL: "mock", supabase: database((table, calls) => { writes.push({table,calls}); return table === "memories" && calls.update ? { data: [{ id: "now" }] } : table === "insights" && (calls.insert || calls.update) ? { data: { id: "real-reply-card" } } : table === 'insights' ? { data: latestCard ?? null } : {}; }), anthropic: { beta: { messages: { stream: (input) => {
      requests.push(input);
      return { on: (_event, callback) => { for (const char of texts.join("")) callback(char); }, finalMessage: async () => ({ content: structuredClone(replies?.[requests.length - 1] ?? content), stop_reason: stop }) };
    } } } } },
    "@/lib/server/usage": { logUsage: async () => {} },
    "@/lib/server/locks": { acquireLock: async () => true, releaseLock: async () => {} },
    "@/lib/server/limits": { aiLimitReached: async () => null, AI_LIMIT_MESSAGES: {} },
    "@/lib/server/log": { logError: (label, error) => { if (!replyContent) console.error(label, error); } },
    "@/lib/server/api": { requireMemory: async () => ({ id: "now", owner_id: "owner", status: "cooking" }), parseBody: async () => ({ success: true, data: { ...(input ?? { kind: "message", text: userText }), wordReview: wordReviewVersion } }), jsonError: (status, error, errorCode) => Response.json({ error, errorCode }, { status }) },
    "@/lib/server/memories": { listMedia: async () => [{ id: "m1", kind: "photo" }] },
    "@/lib/server/cooking/prep": { loadPrep: async () => materialBook ? { materials_version: 1 } : {}, contextText: () => "写真メモ" },
    "@/lib/server/cooking/material-store": { loadMaterialBook: async () => materialBook, saveMaterialBook: async next => { materialBook = next; } },
    "@/lib/server/cooking/persona": { PERSONA: "固定人格", MODE_GUIDE: { short: "固定モード" } },
    "@/lib/server/cooking/layer-context": { layeredPastText: async () => "過去" },
    "@/lib/server/cooking/memory-note": { catchUpMemories: async () => {}, rememberTrip: async () => {}, userUtterances: note.userUtterances },
    "@/lib/server/cooking/signals": signals, "@/lib/server/cooking/turn": turn,
    "@/lib/server/cooking/session-plan": { sessionPlanFor: async () => ({}), sessionPlanText: () => "固定台本" },
    "@/lib/server/cooking/tools": tools, "@/lib/server/cooking/visuals": visualsModule,
    "@/lib/server/cooking/history": { appendMessage: async (_id, message) => { saved.push(message); if (liveHistory) history.push(message); }, loadHistory: async () => liveHistory ? structuredClone(history) : history, pendingToolUses: liveHistory ? historyModule.pendingToolUses : () => [], START_TEXT, REACTION_PREFIX },
    "@/lib/server/kizuki/insight": { makeInsight: async () => true },
  });
  const response = await route.POST(new Request("https://example.invalid"), { params: Promise.resolve({ pageId: "page" }) });
  const payload = await response.text();
  const events = response.ok ? payload.trim().split("\n").map(JSON.parse) : [];
  return { status: response.status, error: response.ok ? null : JSON.parse(payload), shown: events.filter((e) => e.t === "text").map((e) => e.v).join(""), saved, events, requests, writes };
}

test('1106：8回目の理由なしでも、検討なしで自己理解を省いて動画を注文しない', async () => {
  const { createMaterialBook } = await loadShared('src/lib/server/cooking/material-book.ts');
  const a = content => ({ role: 'assistant', content }), u = content => ({ role: 'user', content });
  const prior = [u(START_TEXT), a('このときは？[[photo:1]][[question:photo]]'), u('赤い風車を見つけた。'),
    a('それから？[[photo:1]][[question:tell_someone]]'), u('一本奥の道に入った。'),
    a('そのときは？[[photo:1]][[question:photo]]'), u('急いでなかった。'),
    a('近くでは？[[photo:1]][[question:deepen_detail]]'), u('羽がゆっくり回っていた。'),
    a('何を覚えておきたい？[[photo:1]][[keep]][[question:keep_private]]'), u('特にないかな。'),
    a('ほかに気になることは？'), u('わからない'), a('そうなんだね。')];
  const result = await chat({ prior, userText: 'それだけ。', materialBook: createMaterialBook('now', { title: '架空の散歩' }),
    replyContent: [{ type: 'tool_use', id: 'skipped-confirmation', name: 'finish_cooking', input: finish }], wordReviewVersion: 1 });
  assert.ok(result.requests[0].tools.some(tool => tool.name === 'propose_insight'), '既に話した原文で確かめる道具を残す');
  assert.ok(result.events.some(event => event.t === 'error'));
  assert.equal(result.events.some(event => event.t === 'finished'), false);
  assert.equal(result.writes.some(write => ['recipes', 'render_jobs'].includes(write.table)), false);
});

test('1106：本人が読んだカードと、確認を待つ提案が一致する場合だけ反応を保存する', async () => {
  const first = { type: 'tool_use', id: 'first-tool', name: 'propose_insight', input: { label: '先に歩くきみ', sentence: '先に歩く時間が好きなのかも。', inner: '気になる方へ向かったのかも。' } };
  const second = { type: 'tool_use', id: 'second-tool', name: 'propose_insight', input: { label: '確かめに行くきみ', sentence: '迷ったとき、自分から確かめに行くのかも。', inner: '道を確かめたかったのかも。' } };
  const a = content => ({ role: 'assistant', content }), u = content => ({ role: 'user', content });
  const prior = [a([first]), u([{ type: 'tool_result', tool_use_id: first.id, content: '【反応】ちょっと違うかも\n迷ったから道を見に行っただけ。' }]), a([second])];
  const currentId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const latestInsight = { id: currentId, hypothesis: `${second.input.label}｜${second.input.sentence}｜${second.input.inner}` };
  const reaction = { kind: 'reaction', insightId: currentId, reaction: 'yes' };
  const savedReaction = u([{ type: 'tool_result', tool_use_id: second.id, content: '【反応】合ってる！' }]);
  for (const change of [
    { input: { ...reaction, insightId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' } },
    { prior: [...prior, savedReaction], input: { ...reaction, insightId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' } },
    { latestInsight: { ...latestInsight, hypothesis: `${first.input.label}｜${first.input.sentence}｜${first.input.inner}` } },
    { latestInsight: null },
    { prior: [...prior, a('次の話を聞かせて。')] },
  ]) {
    const rejected = await chat({ prior, input: reaction, latestInsight, liveHistory: true, wordReviewVersion: 1, ...change });
    assert.equal(rejected.status, 409);
    assert.equal(rejected.error.errorCode, 'INSIGHT_CHANGED');
    assert.equal(rejected.requests.length, 0, '古い画面の操作で有料AIを呼ばない');
    assert.equal(rejected.saved.length, 0, '別の提案へのtool_resultを残さない');
    assert.equal(rejected.writes.some(write => write.calls.update || write.calls.insert || write.calls.upsert), false, '反応も動画も書き込まない');
  }
  for (const retry of [false, true]) {
    const accepted = await chat({ prior: retry ? [...prior, savedReaction] : prior, input: reaction, latestInsight, liveHistory: true, wordReviewVersion: 1 });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.saved.filter(message => message.role === 'user').length, retry ? 0 : 1, '応答前の切断から同じカードで再開でき、反応は重ねない');
    const plan = accepted.writes.find(write => write.table === 'recipes' && write.calls.upsert)?.calls.upsert[0].plan;
    assert.equal(plan.insight_label, second.input.label);
    assert.equal(plan.insight_sentence, second.input.sentence);
  }
});

test('1105実会話の報告：一問への「特にない」で終えず、7回目の仮説と本人の確認を通す', async () => {
  const reported = JSON.parse(await readFile(new URL('./fixtures/1105-reported-local-none.json', import.meta.url), 'utf8'));
  const { createMaterialBook } = await loadShared('src/lib/server/cooking/material-book.ts');
  const a = content => ({ role: 'assistant', content }), u = content => ({ role: 'user', content });
  // 固定する実物は報告された5回目の一問一答のみ。これは手順を再現する架空の前後文脈。
  const prior = [u(START_TEXT), a('どの場面？[[pick]][[question:pick]]'), u('[[photo:1]]風車が回っていて、足を止めた。'),
    a('それから？[[photo:1]][[question:photo]]'), u('自分から風車の方へ歩いた。'),
    a('何を覚えておきたい？[[photo:1]][[keep]][[question:keep_private]]'), u('風の音を覚えていたい。'),
    a('近くでは何が見えた？[[photo:1]][[question:deepen_detail]]'), u('赤い羽がゆっくり回っていた。'),
    a(`${reported.question}[[photo:1]][[question:deepen_keep]]`)];
  assert.equal(prior.filter(message => message.role === 'assistant').length, reported.questionTurn);
  const book = () => createMaterialBook('now', { title: '架空の風車散歩' });
  const afterAnswer = [...prior, u(reported.answer)];
  const collected = materialDialogue.collectDialogue(book(), afterAnswer, ['m1']);
  assert.equal(turn.materialTurnPhase(afterAnswer, collected).phase, 'question');
  assert.ok(!collected.items.some(item => item.text === reported.answer));
  assert.equal(collected.items.filter(item => item.source === 'owner').length, 4, '前の原文は残り、直前の辞退を材料へ足さない');
  const rejected = await chat({ prior, userText: reported.answer, materialBook: book(), replyContent: [{ type: 'tool_use', id: 'early-finish', name: reported.observedNextTool, input: finish }] });
  assert.equal(rejected.requests[0].tool_choice.type, 'none');
  assert.equal(rejected.events.some(event => event.t === 'finished'), false);
  assert.equal(rejected.writes.some(write => ['recipes', 'render_jobs'].includes(write.table)), false);
  assert.equal(rejected.saved.some(message => message.role === 'assistant'), false);
  assert.equal(rejected.requests.length, 1, '選択不可の道具を返した場合、検査のための有料再生成を増やさない');

  const sixth = 'そっか、その一瞬は選ばなくて大丈夫。音を聞いているあいだ、何をしていた？[[photo:1]][[question:tell_someone]]';
  const continued = await chat({ prior, userText: reported.answer, materialBook: book(), replyContent: [{ type: 'text', text: sixth }], stop: 'end_turn' });
  assert.match(continued.shown, /その一瞬は選ばなくて大丈夫/);
  assert.equal(continued.events.some(event => ['finished', 'error'].includes(event.t)), false);
  const seventhPrior = [...afterAnswer, a(sixth)], seventhAnswer = '二人とも話さず、その音を聞いてた。';
  const proposal = { type: 'tool_use', id: 'confirm-self', name: 'propose_insight', input: {
    label: '気になった音', sentence: '気になったところへ、自分から近づく時間が残ったのかも。', inner: 'その音を、また思い出したいのかも。',
    evidence: { sentence: '自分から風車の方へ歩いた。', inner: '風の音を覚えていたい。' },
  } };
  const offered = await chat({ prior: seventhPrior, userText: seventhAnswer, materialBook: book(), replyContent: [proposal], wordReviewVersion: 1 });
  assert.equal(offered.requests[0].tool_choice?.type, undefined);
  assert.ok(offered.events.some(event => event.t === 'insight'));
  assert.equal(offered.writes.some(write => ['recipes', 'render_jobs'].includes(write.table)), false, '提案しただけでは結ばない');
  const skipReason = { explanation: '別々の出来事なので、どちらを大切にしているかは原文だけで分からない。', evidence: ['自分から風車の方へ歩いた。', '風の音を覚えていたい。'] };
  const simultaneous = await chat({ prior: seventhPrior, userText: seventhAnswer, materialBook: book(), replyContent: [proposal,
    { type: 'tool_use', id: 'without-confirmation', name: 'finish_cooking', input: { ...finish, insight_skip_reason: skipReason } }], wordReviewVersion: 1 });
  assert.equal(simultaneous.events.some(event => ['insight', 'finished'].includes(event.t)), false, '提案と終了を同時に返して本人の確認を飛ばせない');
  assert.equal(simultaneous.writes.some(write => ['recipes', 'render_jobs'].includes(write.table)), false);
  assert.deepEqual([...replyCheck.toolReplyTexts('finish_cooking', { quote: '風の音を覚えていたい。', insight_skip_reason: skipReason })], ['風の音を覚えていたい。'], '非表示の診断を本人向けの文や引用の検査へ混ぜない');
  const confirmed = await chat({ prior: [...seventhPrior, u(seventhAnswer), a([proposal])], input: { kind: 'reaction', insightId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', reaction: 'yes' }, liveHistory: true, materialBook: book(), wordReviewVersion: 1 });
  assert.ok(confirmed.saved.some(message => message.role === 'user' && message.content.some(block => block.type === 'tool_result' && block.tool_use_id === proposal.id && block.content === '【反応】合ってる！')), '本人の操作を提案へのtool_resultとして保存する');
  const recipe = confirmed.writes.find(write => write.table === 'recipes' && write.calls.upsert)?.calls.upsert[0];
  assert.equal(recipe.plan.insight_label, proposal.input.label);
  assert.equal(recipe.plan.insight_confirmed, true);
  assert.equal(recipe.plan.word_review.state, 'pending', '本人が言葉を確かめてから動画を注文する');
  assert.ok(confirmed.events.some(event => event.t === 'finished'));

  const ended = await chat({ prior, userText: '今日はここまでにしたい。', materialBook: book() });
  assert.ok(ended.events.some(event => event.t === 'finished'), '本当に終わりたいと明示したときは引き留めない');
});

test("1102_07：動画に渡す仮説は締めのAIの書き換えではなく、最後に確かめた原文", async () => {
  const proposal = { role: 'assistant', content: [{ type: 'tool_use', id: 'approved', name: 'propose_insight', input: { label: '本人が見たラベル', sentence: '本人が確かめた一文', inner: '本人が見た根拠' } }] };
  for (const reaction of ['合ってる！', '違うかな']) {
    const result = await chat({ prior: [{ role: 'assistant', content: '何を残したい？[[keep]]' }, proposal,
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'approved', content: `【反応】${reaction}` }] }] });
    const recipe = result.writes.find(write => write.table === 'recipes' && write.calls.upsert)?.calls.upsert[0];
    assert.ok(recipe);
    assert.equal(recipe.plan.insight_label, reaction === '合ってる！' ? '本人が見たラベル' : '');
    assert.equal(recipe.plan.insight_sentence, reaction === '合ってる！' ? '本人が確かめた一文' : '');
  }
});

test('7回目前は提案ツールを渡さず、未提供の道具が返ってもカードと履歴へ保存しない', async () => {
  const { createMaterialBook, addMaterial } = await loadShared('src/lib/server/cooking/material-book.ts');
  let book = createMaterialBook('now');
  for (const [id, kind, text] of [['scene', 'scene', '海で足を止めた。'], ['keep', 'keep', '波の音を覚えていたい。']]) {
    book = addMaterial(book, { id, kind, text, mediaId: 'm1', source: 'owner', sure: true, uses: { video: kind === 'keep' ? ['ending'] : ['scene'], self: ['valued'] } });
  }
  const proposal = { type: 'tool_use', id: 'offer', name: 'propose_insight', input: { label: '波の音', sentence: '足を止めた一瞬が、心に残ったのかも。', inner: '波の音から、その一瞬を思い出したいのかも。' } };
  for (const count of [5, 6, 7]) {
    const prior = Array.from({ length: count - 1 }, (_, index) => [{ role: 'user', content: index ? '海の場面を話した。' : START_TEXT }, { role: 'assistant', content: index === count - 2 ? '何を残したい？[[keep]]' : '聞かせてくれてありがとう。' }]).flat();
    const result = await chat({ prior, userText: '波の音を覚えていたい。', materialBook: book, replyContent: [proposal] });
    assert.equal(result.requests[0].tool_choice?.type !== 'none' && result.requests[0].tools.some(tool => tool.name === 'propose_insight'), count >= 7, `${count}回目`);
    assert.equal(result.events.some(event => event.t === 'insight'), count >= 7);
    assert.equal(result.writes.some(write => write.table === 'insights' && write.calls.insert), count >= 7);
    if (count < 7) assert.equal(result.saved.some(message => message.role === 'assistant'), false);
    assert.equal(result.requests.length, 1, '段階に反した道具のために有料再生成を増やさない');
  }
});

test('7回目に自発的な理由が出たら、回答済みの印と原文で同じ応答中に確かめられる', async () => {
  const { createMaterialBook } = await loadShared('src/lib/server/cooking/material-book.ts');
  const answers = ['[[photo:1]]', '二人で川を見ていた。', '橋の途中で足を止めた。', 'そのあとは、二人とも黙っていた。', '水に葉っぱが流れていた。'];
  const questions = ['どの写真にする？[[pick]][[question:pick]]', '何をしていた？[[photo:1]][[question:photo]]', 'どこで立ち止まった？[[photo:1]][[question:deepen_detail]]', 'そのあとは？[[photo:1]][[question:tell_someone]]', 'そのとき何を見てた？[[photo:1]][[question:tell_someone]]', 'この写真のこと、ほかに話したかったことはある？[[photo:1]][[question:tell_someone]]'];
  const prior = [{ role: 'user', content: START_TEXT }];
  questions.forEach((text, index) => { prior.push({ role: 'assistant', content: text }); if (answers[index]) prior.push({ role: 'user', content: answers[index] }); });
  const reason = 'その静かさを忘れたくないから、この写真を残したい。';
  const result = await chat({ prior, userText: reason, materialBook: createMaterialBook('now'), replyContent: [
    { type: 'text', text: '[[keep-skip:理由は本人の原文で回答済み]]' },
    { type: 'tool_use', id: 'spoken-reason', name: 'propose_insight', input: { label: '川の静かさ', sentence: '川を見ていた静かな時間を、残したいのかも。', inner: '二人で黙っていた時間と、その静かさを忘れたくない気持ちがつながっているのかも。', evidence: { sentence: reason, inner: 'そのあとは、二人とも黙っていた。' } } },
  ] });
  assert.equal(result.requests[0].tools.some(tool => tool.name === 'propose_insight'), true);
  assert.ok(result.requests[0].system.some(part => part.text.includes('7回目の自発的な理由の確認')));
  assert.equal(result.requests.length, 1, '印だけの返事への空の一往復や有料再生成を要求しない');
  assert.ok(result.events.some(event => event.t === 'insight'));
  assert.doesNotMatch(result.shown, /keep-skip/);
});

test("1102_07：実Opusの案内は表示し、再生成の作業メモは履歴にも残さない", async () => {
  const { createMaterialBook } = await loadShared('src/lib/server/cooking/material-book.ts');
  const original = JSON.parse(await readFile(new URL('./fixtures/1102_07-opus-opening.json', import.meta.url), 'utf8'));
  const draft = JSON.parse(await readFile(new URL('./fixtures/1102_07-opus-retry-draft.json', import.meta.url), 'utf8'));
  const book = () => createMaterialBook('now', { title: '図形の庭を歩いた日' });
  const normal = await chat({ prior: [], userText: START_TEXT, replyContent: original.content, stop: original.stop_reason, materialBook: book() });
  assert.match(normal.shown, /さわって選んでくれたらうれしい/);
  assert.equal(normal.requests.length, 1);
  assert.equal(normal.saved.filter(m => m.role === 'assistant').length, 1);
  const rejected = await chat({ prior: [], userText: START_TEXT, replyContent: draft.content, stop: draft.stop_reason, materialBook: book() });
  assert.equal(rejected.shown, '');
  assert.equal(rejected.saved.some(m => m.role === 'assistant'), false);
  assert.equal(rejected.requests.length, 2);
  for (const request of [...normal.requests, ...rejected.requests]) {
    assert.ok(request.messages.every(m => m.role !== 'system'), '運営指示は会話履歴の発言へ混ぜない');
    assert.equal(request.messages.at(-1).role, 'user');
    assert.equal(request.system[1].cache_control.ttl, '1h');
    assert.equal(request.system.at(-1).cache_control, undefined, '毎回の検査結果は固定キャッシュの後');
  }
  assert.match(rejected.requests[1].system.at(-1).text, /以下は表示前の検査結果で、本人への話題ではない/);
});

test('1102_07：実応答19・21〜28は本番routeで再生成せず表示/提案し、仮説だけで動画注文しない', async () => {
  for (const call of [19, 21, 22, 23, 24, 25, 26, 27, 28]) {
    const folder = new URL('../../../../video/review/1102_07/calls/', import.meta.url);
    const response = JSON.parse(await readFile(new URL(`${call}-response.json`, folder), 'utf8'));
    const request = JSON.parse(await readFile(new URL(`${call}-request.json`, folder), 'utf8'));
    const instructionTexts = [...request.system.map(block => block.text), ...request.messages.filter(message => message.role === 'system').map(message => message.content)];
    const materialLine = instructionTexts.flatMap(text => text.split('\n')).find(line => line.startsWith('{"note":') && line.includes('"certain":'));
    const book = { version: 1, memoryId: 'now', askedQuestionIds: [], items: JSON.parse(materialLine).certain.map(item => ({ ...item, sure: true })) };
    const prior = request.messages.filter(message => message.role !== 'system');
    const last = prior.at(-1).content;
    const userText = typeof last === 'string' ? last : last.filter(block => block.type === 'text').map(block => block.text).join('');
    const result = await chat({ prior, userText, replyContent: response.content, stop: response.stop_reason, materialBook: book, wordReviewVersion: 1 });
    assert.equal(result.requests.length, 1, `call ${call}`);
    assert.equal(result.events.some(event => event.t === 'error'), false, `call ${call}`);
    assert.equal(result.saved.filter(message => message.role === 'assistant').length, 1);
    const proposal = response.content.find(block => block.name === 'propose_insight');
    if (proposal) {
      const shown = result.events.find(event => event.t === 'insight');
      assert.ok(shown, `call ${call}: 仮説を本人が確かめられる`);
      for (const field of ['label', 'sentence', 'inner']) assert.equal(shown[field], proposal.input[field]);
      assert.equal(shown.evidence, undefined);
      assert.equal(result.writes.some(write => write.table === 'recipes' || write.table === 'render_jobs'), false, 'yesと最後の言葉確認を飛ばさない');
    } else assert.ok(result.shown.length > 0);
  }
});

test("本番chatルートは1項目だけ仮文字のpropose_insightも返事の仮文字も、表示・履歴・提案へ出さない", async () => {
  const good = { label: "寄り道の時間", sentence: "予定に余白ができたのかも", inner: "海を見て足を止めた" };
  for (const value of ["x", "..."]) {
    const replies = [
      [{ type: "text", text: value }],
      ...["label", "sentence", "inner"].map(field => [{ type: "text", text: "この旅で見つけたことだよ。" }, { type: "tool_use", id: "propose", name: "propose_insight", input: { ...good, [field]: value } }]),
    ];
    for (const replyContent of replies) {
      const result = await chat({ replyContent });
      assert.equal(result.requests.length, 2);
      assert.equal(result.shown, "");
      assert.equal(result.saved.some(message => message.role === "assistant"), false);
      assert.equal(result.events.some(event => event.t === "insight"), false);
      assert.ok(result.events.some(event => event.t === "error"));
    }
  }
});

test("実際のchatルート：closingの有無・本文との併存・重複・不正出力・打切りを扱い、表示と履歴をそろえる", async () => {
  for (const [options, expected] of [
    [{ closing: "結んでおくね。" }, "結んでおくね。"],
    [{}, "話してくれて、ありがとう。この思い出を、このページに結んでおくね。"],
    [{ text: "海だったね。", closing: "結んでおくね。" }, "海だったね。\n\n結んでおくね。"],
    [{ text: "結んでおくね。", closing: "結んでおくね。" }, "結んでおくね。"],
    [{ text: "- Wait, this is an internal note.\n海だったね。[[photo", closing: "結んでおくね。" }, "海だったね。\n\n結んでおくね。"],
    [{ text: ["Wait, this is an internal note.\n", "海だったね。"], closing: "結んでおくね。" }, "海だったね。\n\n結んでおくね。"],
    [{ invalid: true }, ""],
    [{ closing: "結んでおくね。", stop: "max_tokens" }, ""],
  ]) {
    const result = await chat(options);
    assert.equal(result.shown, expected);
    const assistant = result.saved.find((m) => m.role === "assistant");
    assert.ok(assistant.content.every((b) => b.type !== "text" || b.text.trim()), "空のtextブロックを履歴に残さない");
    assert.equal(assistant.content.filter((b) => b.type === "text").map((b) => b.text).join(""), expected);
    assert.equal(result.events.some((e) => e.t === "finished"), !options.invalid && options.stop !== "max_tokens");
    assert.equal(result.requests.length, 1, "会話1ターンにAIは1回");
    assert.deepEqual(result.requests[0].system[1].cache_control, { type: "ephemeral", ttl: "1h" });
    assert.equal(result.requests[0].system[1].text, "固定モード\n\n過去\n\n固定台本\n\n写真メモ");
  }
});

test("おわりの一文：1つの発言で続けて言った文はそのまま。別々の発言はつなげない", () => {
  const said = ["焚き火の夜かな。この3人だったからかな", "気をつかわなくていい自分、かな。あの感じ、久しぶりだったし", "別の発言。"];
  assert.equal(turn.finishWords({ keep_quote: "気をつかわなくていい自分、かな。あの感じ、久しぶりだったし" }, "", said).keep_quote, "気をつかわなくていい自分、かな。あの感じ、久しぶりだったし");
  // 別々の発言はつなげない
  assert.equal(turn.finishWords({ keep_quote: "あの感じ、久しぶりだったし別の発言" }, "", said).keep_quote, "");
});

test("おわりの一文：長い答えをまるごと選んだら、条件に合う最初の一文。前の話を指す文は出さない", () => {
  const long = "あの喫茶店で「自分で決めた時間って、こんなに満たされるんだ」って思ったこと、かな。来月から就活が始まるし、ちょっと怖いんだけど、そのとき思い出せたらいいなって。";
  const said = [long, "それがなんか一番よかったんだよね。", "ちょっと疲れてた。でも夕日はよかった"];
  assert.equal(turn.finishWords({ keep_quote: long }, "", said).keep_quote, "あの喫茶店で「自分で決めた時間って、こんなに満たされるんだ」って思ったこと、かな。");
  // 最初の一文が本人の言葉の場面と同じなら、次の一文
  assert.equal(turn.finishWords({ keep_quote: long }, "あの喫茶店で「自分で決めた時間って、こんなに満たされるんだ」って思ったこと、かな。", said).keep_quote, "来月から就活が始まるし、ちょっと怖いんだけど、そのとき思い出せたらいいなって。");
  assert.equal(signals.needsContext("でも夕日はよかった"), true);
  assert.equal(signals.needsContext("あの夜がいちばん、素のままだった気がする"), false);
  assert.equal(turn.finishWords({ keep_quote: "それがなんか一番よかったんだよね。" }, "", said).keep_quote, "");
});

test("写真をさわって選ぶしるし：途中で切れた [[pick]] は流さず、本人の [[photo:3]] は言葉に数えない", () => {
  const shown = [];
  const filter = signals.createLineFilter((t) => shown.push(t));
  filter.push("どの1枚がいちばん残したい？[[pi");
  assert.equal(shown.join(""), "どの1枚がいちばん残したい？");
  filter.push("ck]]");
  filter.flush();
  assert.equal(shown.join(""), "どの1枚がいちばん残したい？[[pick]]");
  assert.equal(signals.isMetaLine("[[pick]]"), false);
});

test("撮った日時：動画の作成日時を読み、旅の期間に入る日時だけを信じる（撮った順に並べる）", async () => {
  const mediaTime = await load("../../media-time.ts", {});
  const box = (type, body) => {
    const out = new Uint8Array(8 + body.length);
    new DataView(out.buffer).setUint32(0, out.length);
    out.set([...type].map((c) => c.charCodeAt(0)), 4);
    out.set(body, 8);
    return out;
  };
  const mvhd = new Uint8Array(20);
  const created = Date.parse("2026-10-10T08:00:00Z") / 1000 + 2_082_844_800;
  new DataView(mvhd.buffer).setUint32(4, created);
  const file = new Blob([box("ftyp", new Uint8Array(8)), box("mdat", new Uint8Array(32)), box("moov", box("mvhd", mvhd))]);
  assert.equal((await mediaTime.videoCreatedAt(file)).toISOString(), "2026-10-10T08:00:00.000Z");
  assert.equal(await mediaTime.videoCreatedAt(new Blob([box("ftyp", new Uint8Array(8))])), null);
  // 旅の期間（前後1日）に入る候補を優先。書き出し直した日時（更新日時）は、期間外なら使わない
  const inTrip = new Date("2026-10-11T03:00:00Z");
  const later = new Date("2026-10-15T12:00:00Z");
  assert.equal(mediaTime.pickTakenAt([{ date: null, trusted: true }, { date: later, trusted: false }], "2026-10-10", "2026-10-11"), null);
  assert.equal(mediaTime.pickTakenAt([{ date: null, trusted: true }, { date: inTrip, trusted: false }], "2026-10-10", "2026-10-11"), inTrip.toISOString());
  assert.equal(mediaTime.pickTakenAt([{ date: later, trusted: true }, { date: null, trusted: false }], "2026-10-10", "2026-10-11"), later.toISOString());
});

test("言葉以外で見せる材料：話した写真は会話から決める。色は本人が言ったときだけ、話に出たものは決まった一覧から3つまで", async () => {
  const visuals = visualsModule;
  const media = ["a", "b", "c", "d"].map((id) => ({ id }));
  const history = [
    { role: "user", content: "【開始】" },
    { role: "assistant", content: [{ type: "text", text: "[[photo:1]]この川、きれいだね。" }] },
    { role: "user", content: "めちゃくちゃ綺麗な水色の川かな" },
    { role: "assistant", content: [{ type: "text", text: "[[photo:2]]これは？" }] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "x", content: "【反応】合ってる！" }] },
    { role: "assistant", content: [{ type: "text", text: "いちばん残したい1枚は？[[pick]]" }] },
    { role: "user", content: "[[photo:4]]" },
  ];
  assert.deepEqual(visuals.talkedMedia(history, media), ["a", "d"]);
  const said = ["めちゃくちゃ綺麗な水色の川かな", "帰りに焼肉食べながら、行きの曲の話で笑った"];
  const v = visuals.finishVisuals({ trip_color: "mizuiro", motifs: [{ media: 1, motif: "river" }, { media: 1, motif: "river" }, { media: 9, motif: "car" }, { media: 2, motif: "dragon" }, { media: 3, motif: "food" }, { media: 4, motif: "music" }, { media: 4, motif: "laugh" }] }, media, history, said);
  assert.equal(v.trip_color, "mizuiro");
  assert.deepEqual(v.motifs, [{ media_id: "a", motif: "river" }, { media_id: "c", motif: "food" }, { media_id: "d", motif: "music" }]);
  // 本人が話していないもの（写真メモにだけあるもの）は出さない：本人は山も雪も言っていない
  assert.deepEqual(visuals.finishVisuals({ motifs: [{ media: 1, motif: "mountain" }, { media: 2, motif: "snow" }, { media: 3, motif: "laugh" }] }, media, history, said).motifs, [{ media_id: "c", motif: "laugh" }]);
  // 本人が言っていない色は使わない
  assert.equal(visuals.finishVisuals({ trip_color: "yuyake" }, media, history, said).trip_color, null);
  assert.equal(visuals.finishVisuals({}, media, history, said).trip_color, null);
});

test("覚えている色：その写真に向けた本人の返事に色の言葉があるときだけ、写真の場面に2つまで（言い直しのある写真・動画・面白いの白は使わない）", () => {
  const media = [{ id: "a", kind: "photo" }, { id: "b", kind: "photo" }, { id: "c", kind: "video" }, { id: "d", kind: "photo" }, { id: "e", kind: "photo" }];
  const history = [
    { role: "user", content: "【開始】" },
    { role: "assistant", content: [{ type: "text", text: "[[photo:1]]この川、どうだった？" }] },
    { role: "user", content: "めちゃくちゃ綺麗な水色の川かな" },
    { role: "assistant", content: [{ type: "text", text: "[[photo:2]]これは？" }] },
    { role: "user", content: "焼きそば作ったところ。面白い味だった" },
    { role: "assistant", content: [{ type: "text", text: "[[photo:3]]この動画は？" }] },
    { role: "user", content: "夕日がオレンジで最高だった" },
    { role: "assistant", content: [{ type: "text", text: "[[photo:4]]ここは？" }] },
    { role: "user", content: "空が真っ青だった" },
    { role: "user", content: "あ、ちがう、それはさっきの写真の話" },
    { role: "assistant", content: [{ type: "text", text: "[[photo:5]]最後のこれは？" }] },
    { role: "user", content: "夜空の星がすごかった。紺色の空" },
  ];
  const v = visualsModule.finishVisuals({ touches: [ct(1, "mizuiro", "めちゃくちゃ綺麗な水色の川かな"), ct(1, "ao", "めちゃくちゃ綺麗な水色の川かな"), ct(2, "shiro", "面白い味だった"), ct(3, "yuyake", "夕日がオレンジで最高だった"), ct(4, "ao", "空が真っ青だった"), ct(5, "kon", "夜空の星がすごかった")] }, media, history, []);
  assert.deepEqual(v.color_scenes, [{ media_id: "a", color: "mizuiro", word: "水色" }, { media_id: "e", color: "kon", word: "夜空" }]);
  // 本人がその写真で言っていない色（ほかの写真で言った色）は使わない
  assert.deepEqual(visualsModule.finishVisuals({ touches: [ct(2, "mizuiro", "水色")] }, media, history, []).color_scenes, []);
  assert.deepEqual(visualsModule.finishVisuals({}, media, history, []).color_scenes, []);
  // 2つまで
  const many = [1, 5, 1].map((m) => (m === 1 ? ct(1, "mizuiro", "めちゃくちゃ綺麗な水色の川かな") : ct(5, "kon", "夜空の星がすごかった")));
  assert.equal(visualsModule.finishVisuals({ touches: many }, media, history, []).color_scenes.length, 2);
  // この旅の色も「面白い」を白にしない
  assert.equal(visualsModule.finishVisuals({ trip_color: "shiro" }, media, history, ["面白い味だった"]).trip_color, null);
  // 打ち消した色・人の言葉の中の色は使わない（10/18 Codexの見直し）
  const lastClause = (text) => text.split(/[、,。]/u).filter(Boolean).pop();
  const said = (text) => [{ role: "user", content: "【開始】" }, { role: "assistant", content: [{ type: "text", text: "[[photo:1]]この川は？" }] }, { role: "user", content: text }];
  assert.deepEqual(visualsModule.finishVisuals({ touches: [ct(1, "mizuiro", lastClause("水色には見えなかった"))] }, media, said("水色には見えなかった"), []).color_scenes, []);
  assert.deepEqual(visualsModule.finishVisuals({ touches: [ct(1, "mizuiro", lastClause("友達は『水色がきれい』と言っていた"))] }, media, said("友達は『水色がきれい』と言っていた"), []).color_scenes, []);
  assert.deepEqual(visualsModule.finishVisuals({ touches: [ct(1, "mizuiro", lastClause("にごってたけど、ところどころ水色だった"))] }, media, said("にごってたけど、ところどころ水色だった"), []).color_scenes, [{ media_id: "a", color: "mizuiro", word: "水色" }]);
  // Codexの3回目：色より前の打ち消し（「見えなかった水色」）も数えない。打ち消しのある文は、迷うので使わない
  assert.deepEqual(visualsModule.finishVisuals({ touches: [ct(1, "mizuiro", lastClause("肉眼では見えなかった水色だね"))] }, media, said("肉眼では見えなかった水色だね"), []).color_scenes, []);
  assert.equal(visualsModule.finishVisuals({ trip_color: "mizuiro" }, media, history, ["水色じゃなかった"]).trip_color, null);
  // Codexの2回目：読点で離れた打ち消し・かっこのない「〜と言っていた」も数えない。本人の「と思った」は数える
  assert.deepEqual(visualsModule.finishVisuals({ touches: [ct(1, "mizuiro", lastClause("水色には、見えなかった"))] }, media, said("水色には、見えなかった"), []).color_scenes, []);
  assert.deepEqual(visualsModule.finishVisuals({ touches: [ct(1, "mizuiro", lastClause("友達は水色がきれいと言っていた"))] }, media, said("友達は水色がきれいと言っていた"), []).color_scenes, []);
  assert.deepEqual(visualsModule.finishVisuals({ touches: [ct(1, "mizuiro", lastClause("水色がきれいだなと思った"))] }, media, said("水色がきれいだなと思った"), []).color_scenes, [{ media_id: "a", color: "mizuiro", word: "水色" }]);
});

test("素材と演出（10/18）：素材は本人の一文の読点で区切ったまとまりと丸ごと同じときだけ。REMORIのひとことは本人の引用つきで、楽しんだ場面だけ・決めつけない・事実を作らない・山場以外・1つまで。1本に3つまで", () => {
  const ask = (n, text) => ({ role: "assistant", content: [{ type: "text", text: `[[photo:${n}]] ${text}` }] });
  const me = (text) => ({ role: "user", content: text });
  const media = ["a", "b", "c", "d", "e"].map((id, i) => ({ id, kind: i === 2 ? "video" : "photo" }));
  const history = [
    me("開始"),
    ask(1, "この川は？"), me("みんな「やば」しか言ってなかった。やばやば言って爆笑してた"),
    ask(2, "このときは？"), me("ぼーっと3時間くらい見てた"),
    ask(3, "この動画は？"), me("一気に追い越したところ"),
    ask(4, "夕方は？"), me("ほっとした"),
    ask(5, "最後は？"), me("また来たい"),
  ];
  const run = (touches, peak, h = history, said = []) => visualsModule.finishVisuals({ touches, peak_media: peak }, media, h, said).touches;
  const laugh = "やばやば言って爆笑してた";
  // 本人がその写真で言っていない言葉・まとまりの一部だけの言葉は使わない
  assert.deepEqual(run([touch(2, "一気に追い越したところ", { pace: "quick" })]), []);
  assert.deepEqual(run([touch(2, "ぼーっと3時間", { pace: "slow" })]), [], "まとまりの一部だけは使わない");
  // ゆっくり（写真）・目立たせる言葉（本人の言葉の中）
  const slow = run([touch(2, "ぼーっと3時間くらい見てた", { pace: "slow", light: "warm", word: "ぼーっと", word_style: "soft" })])[0];
  assert.deepEqual([slow.media_id, slow.pace, slow.light, slow.word, slow.word_style], ["b", "slow", "warm", "ぼーっと", "soft"]);
  assert.equal(run([touch(2, "ぼーっと3時間くらい見てた", { word: "ずっと", word_style: "big" })]).length, 0, "本人の言葉にない言葉は目立たせない");
  // 色を残す場面には光を重ねない・動画の場面は時間の流れを変えない
  assert.equal(run([touch(1, "水色でやばかった", { color: "mizuiro", light: "cool" })], undefined, [me("開始"), ask(1, "この川は？"), me("水色でやばかった")])[0]?.light ?? null, null);
  assert.equal(run([touch(3, "一気に追い越したところ", { pace: "quick", light: "sparkle" })])[0].pace, null);
  // REMORIのひとこと
  assert.equal(run([touch(1, laugh, { word: "やば", word_style: "echo", remori_line: "「やば」" })])[0].remori_line, "「やば」");
  assert.equal(run([touch(1, laugh, { word: "やば", remori_line: "みんな「やば」しか言ってない" })])[0].remori_line, null, "引用の外の説明で事実を付け足さない");
  assert.equal(run([touch(1, laugh, { word: "やば", remori_line: "「最高」って言ってたね" })])[0].remori_line, null, "「」の中が本人の言葉でない");
  assert.equal(run([touch(1, laugh, { word: "やば", remori_line: "みんな「やば」しか言ってない" })], 1)[0].remori_line, null, "山場では使わない");
  assert.equal(run([touch(1, laugh, { word: "やば", remori_line: "「やば」、3回目だよ" })])[0].remori_line, null, "本人が言っていない回数");
  assert.equal(run([touch(1, laugh, { word: "やば", remori_line: "ノリよすぎ" })])[0].remori_line, null, "本人の言葉の引用がない");
  assert.equal(run([touch(1, laugh, { word: "やば", remori_line: "「やば」、口ぐせだね" })])[0].remori_line, null, "決めつける言葉（口ぐせ）");
  assert.equal(run([touch(2, "ぼーっと3時間くらい見てた", { pace: "slow", remori_line: "「ぼーっと」しすぎ" })])[0].remori_line, null, "楽しんでいたしるしがない");
  const teased = [me("開始"), ask(1, "このときは？"), me("みんなに笑われて、恥ずかしくて帰りたかった")];
  assert.deepEqual(run([touch(1, "恥ずかしくて帰りたかった", { remori_line: "「笑われて」、いじられ役", remori_mood: "happy" })], undefined, teased).map((t) => t.remori_line), [], "笑われた・恥ずかしいは楽しんだしるしではない（ほかの部品もないので使わない）");
  // Codexの見直し3回目：打ち消した文の言葉は、ひとことの引用にも、楽しんだしるしにも使わない
  const notFun = [me("開始"), ask(1, "このときは？"), me("楽しかったわけではない。みんなで笑った写真は残したい")];
  const notFunTouch = run([touch(1, "みんなで笑った写真は残したい", { remori_line: "「楽しかった」、いいね", remori_mood: "happy" })], undefined, notFun)[0];
  assert.deepEqual([notFunTouch?.remori_line ?? null, notFunTouch?.remori_mood ?? null], [null, null], "引用も、うれしい顔も使わない");
  const heavy = run([touch(1, laugh, { word: "やば", remori_line: "みんな「やば」しか言ってない", remori_mood: "happy" })], undefined, history, ["実はちょっとつらかった"])[0];
  assert.deepEqual([heavy.remori_line, heavy.remori_mood], [null, null], "重い話の旅では、ひとこともうれしい顔も出さない");
  // 意味が逆になる切り取り：打ち消し・比べる言い方のまとまりは使わない
  assert.deepEqual(run([touch(1, "楽しいとは思わなかった", { light: "sparkle", word: "楽しい" })], undefined, [me("開始"), ask(1, "どうだった？"), me("楽しいとは思わなかった。早く帰りたかった")]), []);
  assert.deepEqual(run([touch(1, "楽しいどころか苦痛だった", { light: "sparkle", word: "楽しい" })], undefined, [me("開始"), ask(1, "どうだった？"), me("楽しいどころか苦痛だった")]), []);
  // 1本に3つまで・ひとことは1つまで
  const many = run([
    touch(1, laugh, { word: "やば", remori_line: "「やば」" }), touch(2, "ぼーっと3時間くらい見てた", { pace: "slow" }),
    touch(4, "ほっとした", { word: "ほっとした", word_style: "soft" }), touch(5, "また来たい", { light: "warm" }),
  ]);
  assert.equal(many.length, 3);
  assert.equal(many.filter((t) => t.remori_line).length, 1);
});

test("ノートの失敗・旧版の移行を次の振り返りで再試行する。新しいv3は呼び直さない", async () => {
  for (const [version, updatedAt, expected] of [[2, "2026-10-17", 1], [3, "2026-10-15", 1], [3, "2026-10-17", 0]]) {
    let calls = 0;
    const { loaded } = await memoryNote({ rebuild: async () => { calls++; return null; }, resolve(table) {
      if (table === "memories") return { data: [] };
      if (table === "trip_cards") return { data: [{ updated_at: "2026-10-16" }] };
      if (table === "owner_notes") return { data: { updated_at: updatedAt, note: { version } } };
      return {};
    } });
    await loaded.catchUpMemories("本人", "今の旅");
    assert.equal(calls, expected);
  }
});

// AI待機中の本人の回答・新しい材料を上書きしない検査はhypothesis-note.test.mjsで実DB境界を差し替えて行う。

test('最後の場面順で山場直前の演出を外してから、一文の重複を消す', () => {
  const media=[1,2,3].map(n=>({id:`m${n}`,kind:'photo'}));
  const words=['光がきれいだった。','急がなくてよかった。','同じところで笑っていた。'];
  const history=words.flatMap((content,i)=>[{role:'assistant',content:`[[photo:${i+1}]]どんな場面？`},{role:'user',content}]);
  const input={peak_media:3,touches:[touch(1,words[0],{light:'warm'}),touch(2,words[1],{pace:'slow'}),touch(3,words[2],{pace:'quick'})]};
  const parts=visualsModule.finishVisuals(input,media,history,words,[],['m1','m2','m3']);
  assert.equal(parts.touches.some(t=>t.media_id==='m2'),false);
  assert.equal(parts.touches.find(t=>t.media_id==='m1').light,'warm');
  assert.equal(parts.touches.some(t=>t.media_id==='m3'),false, 'quickを外して空になった演出も残さない');
  const scenes=[{media_id:'m2',caption:words[1],said:true,beat:'moment'}];
  assert.equal(turn.withoutRepeats(scenes,words[1],'',new Set(parts.touches.map(t=>t.media_id)))[0].caption,'');
});

test("1102_04：理由の印はREMORIだけを信用し、聞いた直後の本人の一文を最優先する", () => {
  const history = [
    { role: "user", content: "[[keep]][[keep-skip:病気]]" },
    { role: "assistant", content: "[[keep]]この時間の何を残したい？" },
    { role: "user", content: "[[photo:1]]自分の歩幅で歩けたことを覚えていたい。" },
    { role: "assistant", content: "ほかの場面では？" },
    { role: "user", content: "朝のパンが香ばしかった。" },
  ];
  assert.equal(turn.keepState(history.slice(0, 1)).asked, false);
  assert.equal(turn.keepState(history.slice(0, 1)).skipped, false);
  const replies = turn.keepReplies(history);
  assert.deepEqual(replies, ["自分の歩幅で歩けたことを覚えていたい。"]);
  const said = [...replies, "朝のパンが香ばしかった。"];
  assert.equal(turn.finishWords({ keep_quote: said[1] }, "", said, replies).keep_quote, said[0]);
  assert.equal(turn.finishWords({}, "", said, replies).keep_quote, said[0]);
  const denied = "楽しかったわけではない。";
  assert.equal(turn.finishWords({}, "", [denied], [denied]).keep_quote, denied);
  const reported = "「ずっと覚えていたい」って友達が言った。";
  assert.notEqual(turn.finishWords({ keep_quote: "ずっと覚えていたい" }, "", turn.ownWords([reported])).keep_quote, "ずっと覚えていたい");
});

test("1102_04：提案・締めは質問前に通さず、例外・2回の上限・再接続を守る", async () => {
  for (const name of ["propose_insight", "finish_cooking"]) {
    const message = { role: "assistant", content: [{ type: "tool_use", name }] };
    assert.equal(turn.needsKeepRetry([], message), true);
    assert.equal(turn.needsKeepRetry([{ role: "assistant", content: "[[keep]]" }], message), true);
    assert.equal(turn.needsKeepRetry([], { ...message, content: [{ type: "text", text: "[[keep]]理由は？" }, ...message.content] }), true);
    assert.equal(turn.needsKeepRetry([{ role: "assistant", content: "[[keep]]理由は？" }], message), false);
    assert.equal(turn.needsKeepRetry([{ role: "assistant", content: "[[keep-skip: ]]" }], message), true);
    assert.equal(turn.needsKeepRetry([], { ...message, content: [{ type: "text", text: "[[keep-skip:別れの話なので深く聞かない]]" }, ...message.content] }), false);
    assert.equal(turn.needsKeepRetry([{ role: "user", content: turn.WRAP_TEXT }], message), false);
    const retry = { role: "assistant", content: turn.KEEP_RETRY };
    assert.equal(turn.needsKeepRetry([retry], message), true);
    assert.equal(turn.needsKeepRetry([retry, retry], message), false);
  }
  // 質問中の終了は、理由を再生成して通すのではなく、初回から道具の選択・実行を止める。
  const rejected = await chat({ prior: [{ role: "user", content: "海が好き。" }], userText: "うん", replyContent: [{ type: "tool_use", id: "finish", name: "finish_cooking", input: finish }] });
  assert.equal(rejected.requests.length, 1);
  assert.equal(rejected.requests[0].tool_choice.type, 'none');
  assert.equal(rejected.saved.filter(m => m.role === 'assistant').length, 0);
  assert.equal(rejected.events.filter(e => e.t === "finished").length, 0);
  assert.ok(rejected.events.some(e => e.t === 'error'));
  const asked = await chat({ prior: [{ role: "user", content: "海が好き。" }], userText: '波の音が好き。', replyContent: [
    { type: "text", text: "[[keep]]この場面の何を覚えていたい？" },
  ] });
  assert.equal(asked.requests.length, 1);
  assert.equal(asked.events.some(e => e.t === "finished"), false);
  assert.equal(asked.shown, "この場面の何を覚えていたい？");
  assert.equal(turn.keepState(asked.saved).asked, true);
  assert.equal(turn.stripKeepMarks("[[keep-skip:病気の話]]受け止めたよ。[[keep-retry]]"), "受け止めたよ。");
});

test("同じ写真が3往復でも残したい場面を勝手に切り替えない", () => {
  const history = [
    { role: "assistant", content: "[[photo:1]]何を見た？" }, { role: "user", content: "風車が見えた。" },
    { role: "assistant", content: "[[photo:1]]どんな風車？" }, { role: "user", content: "白い羽が回っていた。" },
    { role: "assistant", content: "そのあとは？" }, { role: "user", content: "広場で休んだ。" },
  ];
  assert.equal(turn.photoTurnGuide(history.slice(0, 4), 3), null);
  assert.match(turn.turnGuide(history, [], 3), /3往復.*回数だけで写真を切り替えず.*\[\[photo:1\]\]/s);
  assert.equal(turn.photoTurnGuide(history, 1), null);
  assert.equal(turn.photoTurnGuide([...history, { role: "user", content: "[[photo:2]]駅でパンを食べた。" }], 3), null);
  assert.doesNotMatch(turn.turnGuide([...history, ...Array.from({length: 4}, () => ({role: "user", content: "続き"}))], [], 3), /次の質問の向き/);
});

test("1102_04：話す写真が増えると、その写真に向けた本人の言葉がある場面も増える", () => {
  const media = [{ id: "windmill", kind: "photo" }, { id: "station", kind: "photo" }];
  const input = { scenes: [{ media: 1, caption: "風車の音が心地よかった。" }, { media: 2, caption: "駅のパンが香ばしかった。" }] };
  const first = [{ role: "assistant", content: "[[photo:1]]どうだった？" }, { role: "user", content: "風車の音が心地よかった。" }];
  const before = turn.finishScenes(input, media, turn.photoReplies(first));
  const after = turn.finishScenes(input, media, turn.photoReplies([...first, { role: "assistant", content: "[[photo:2]]ここでは？" }, { role: "user", content: "駅のパンが香ばしかった。" }]));
  assert.equal(before.scenes.filter(s => s.said).length, 1);
  assert.equal(after.scenes.filter(s => s.said).length, 2);
  assert.equal(turn.checkCaption("駅のパンが香ばしかった。", 1, turn.photoReplies(first)).said, false);
});

test("1102_04：選んだ素材を補い、12を超えたら本人の言葉と山場を保ち全体を間引く", async () => {
  const media = Array.from({length: 20}, (_, i) => ({id: `m${i+1}`, kind: i === 19 ? "video" : "photo"}));
  const words = { said: new Map([[17, ["帰りの汽車でほっとした。"]]]), doubtful: new Set(), talkedAbout: new Set([17]) };
  const selected = turn.finishScenes({ scenes: [{media: 1, caption: ""}], peak_media: 20 }, media, words);
  assert.equal(selected.scenes.length, 12);
  assert.equal(selected.scenes.at(-1).media_id, "m20");
  assert.ok(selected.scenes.find(s => s.media_id === "m17").said);
  assert.ok(selected.scenes.some(s => s.media_id === "m1"));
  assert.ok(selected.scenes.some(s => s.media_id === "m19"));
  assert.deepEqual(turn.finishScenes({scenes: [{media: 4, caption: ""}], peak_media: 2}, media.slice(0, 5)).scenes.map(s => s.media_id), ["m1", "m3", "m4", "m5", "m2"]);
  const { selectCoveredScenes } = await import("../../../../video/scene-selection.mjs");
  for (let n = 1; n <= 20; n++) {
    const rows = media.slice(0,n).map((m,i) => ({...m, said: i % 3 === 0}));
    assert.deepEqual(signals.selectCoveredScenes(rows,12,s => s.id === `m${n}`), selectCoveredScenes(rows,12,s => s.id === `m${n}`));
  }
});

test('1102_04：対応アプリだけ確認待ちになり、旧アプリは従来どおり注文する', async () => {
  for (const wordReviewVersion of [undefined, 1]) {
    const result = await chat({ wordReviewVersion });
    const recipe = result.writes.find(w=>w.table==='recipes' && w.calls.upsert)?.calls.upsert[0];
    assert.ok(recipe);
    assert.equal(recipe.plan.word_review?.state, wordReviewVersion ? 'pending' : undefined);
    assert.equal(result.writes.filter(w=>w.table==='render_jobs' && w.calls.insert).length, wordReviewVersion ? 0 : 1);
  }
});

test('C3：言葉にできない返事が続いても10回目にAIを呼ばず、空の仮説で動画へ進む', async () => {
  const { createMaterialBook } = await loadShared('src/lib/server/cooking/material-book.ts');
  const prior = Array.from({length:9},()=>[{role:'assistant',content:'この写真のどこを残そうか。[[question:pick]]'}, {role:'user',content:'わからない'}]).flat();
  for (const wordReviewVersion of [undefined, 1]) {
    const result = await chat({prior,wordReviewVersion,userText:'うまく言えない',materialBook:createMaterialBook('now',{title:'架空の風車散歩',who:'友だち',where:'架空の岬',when:'2026-05-02'})});
    assert.equal(result.requests.length,0);
    assert.ok(result.events.some(e=>e.t==='finished'));
    assert.ok(!result.events.some(e=>e.t==='insight'||e.t==='error'));
    const plan=result.writes.find(w=>w.table==='recipes'&&w.calls.upsert)?.calls.upsert[0].plan;
    assert.equal(plan.quote,'');assert.equal(plan.keep_quote,'');assert.equal(plan.insight_label,'');
    assert.ok(editingApi.validEditPlan(plan.edit));
    assert.equal(plan.word_review?.state,wordReviewVersion?'pending':undefined);
  }
});
