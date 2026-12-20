import test from "node:test";
import "./double-check.test.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SourceTextModule, SyntheticModule } from "node:vm";
import ts from "typescript";

// 気づきと変化の仕組み（docs/inner-design/kizuki.md）の、決まった計算の確かめ。AI・DB・鍵・通信は使わない。
// 実行：node --experimental-vm-modules --test src/lib/server/kizuki/kizuki.test.mjs
// .ts を、拡張子なしの相対の読み込みもふくめて、その場で読みかえて動かす（DBだけ差し替える）。
const here = path.dirname(fileURLToPath(import.meta.url));
const MOCKS = { "../cooking/hypothesis-note": { loadHypothesisNote: async () => null }, "../book-summary": { relatedBookText: async () => "" }, "server-only": {}, "../clients": { supabase: {}, anthropic: {}, MODELS: {} }, "../owners": { getSelfName: async () => null } };
const cache = new Map();
const synthetic = (ns) =>
  new SyntheticModule(Object.keys(ns), function () {
    for (const [key, value] of Object.entries(ns)) this.setExport(key, value);
  });
async function loadTs(file) {
  if (cache.has(file)) return cache.get(file);
  const source = await readFile(file, "utf8");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = new SourceTextModule(output, { identifier: file });
  cache.set(file, mod);
  await mod.link(async (specifier) => {
    if (specifier in MOCKS) return synthetic(MOCKS[specifier]);
    if (specifier.startsWith(".")) return loadTs(path.resolve(path.dirname(file), specifier.endsWith(".ts") ? specifier : `${specifier}.ts`));
    return synthetic(await import(specifier));
  });
  return mod;
}
async function load(rel) {
  const mod = await loadTs(path.resolve(here, rel));
  if (mod.status !== "evaluated") await mod.evaluate();
  return mod.namespace;
}

const shapes = await load("./shapes.ts");
const steps = await load("./steps.ts");
const replyCheck = await load("../cooking/reply-check.ts");
const changes = await load("./changes.ts");
const schedule = await load("./schedule.ts");
const persona = await load("./persona.ts");
const tools = await load("./tools.ts");
const talk = await load("./talk.ts");
const insightRules = await load("./insight-rules.ts");
const voice = await load("../cooking/voice.ts");
const tripPersona = await load("../cooking/persona.ts");

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-20T12:00:00+09:00");
const iso = (ms) => new Date(ms).toISOString();

const event = (over = {}) => ({
  id: "e1", kind: "trip", title: "海まで、ふたりで", date: "2026-11-20", boundAt: iso(NOW - 10 * DAY), together: "with",
  axes: null, keepReason: "", confirmedSelf: null, happening: "", heavy: false, bookWords: [], ...over,
});

test("思い出の振り返りの決まり（PERSONA）は、依頼1102_07の原文の境界と短い話し方を保つ", () => {
  const hash = createHash("sha256").update(tripPersona.PERSONA).digest("hex");
  // 10/23：会話を6〜8往復に短くした（社長「14回は結構長い」）・深掘りは3回まで。10/24：1問ずつのカードの「答えのきっかけ」と声の受け止め方・前の旅のつなぎ方と問いの意味（社長）。わざと変えたときだけ、ここを直す
  // 11/2：依頼1102_03で定型文を思い出へ変更し、本人の呼び方と移動を前提にしない決まりを追加。
  // 10/29：REMORI単体・アプリの中の本・胸はあわじ結びだけ、に合わせた2行の変更。
  // 1102_04：理由の質問の印・重い話の例外と、7/8/10回の中に収める順番を追加。
  // 1102_06：未知を断定しない・地図から具体的に聞く・受け止める回・原文で仮説を確かめる。
  // 1102_07：社長「言い過ぎ」「本人にあまり負荷をかけすぎない」に従い、
  // 根拠のない場面追加・毎回の質問・回数だけで作る仮説を外した文面へ更新。
  // 実Opusの案内が固定相づちで拒否されたため、社長「会話チック」に戻す。
  // 引用を全表示文へ強制せず、仮説の原文は非表示のevidenceで照合する。
  // 11/2再返却：本人原文を先に選ぶ生成手順と、現地時刻不明の扱いを追加。意味の語尾検査へ戻さない。
  // 全文監査後：社長「会話チック」「AIって分かんなくなった時にごまかす方向ですんで、やめてほしい」「一つ一つの行動に意味」に照らし、
  // 写真番号を本文で呼ばず、不明語は短く確認し、空き枠だけで全員に予定変更を聞く指示を外す。
  // 会話を止める正規表現を増やす変更ではない。実応答の自然さは保存済み履歴から別途再確認する。
  // 11/3：短い返事の復唱を減らし、選んだ動画の一瞬を聞く。同じ一言だけの仮説は省く。
  // 11/3再返却：7回目より前の提案を止め、本人の場面・出来事・残す理由の不足から聞く。
  // 11/3想定会話：一文の問いも許し、短答・局所拒否・自発的な理由を質問表の都合で処理しない。
  // 11/5：一問の「特にない」で自己理解の確認を飛ばさず、質問中の早期終了を禁止。
  // 11/6：素材選択の「写真だけでいい」を会話終了へ変えず、明示した終了の例に修正。
  assert.equal(hash, "4e2aabb1b4864a262d09e1937f66515cd5000b0bcb28b5ecf984f75805c42c21");
  // 旧VOICEの軽いいじり・毎回次の質問へ進む文を丸ごと戻さず、共有する話し方を確かめる。
  for (const rule of [/一人称は「ぼく」/, /やわらかいタメ口/, /(?:1〜3|2〜3)文/, /90字以内/, /(?:聞くことは一つだけ|質問は1回に1つだけ)/]) {
    assert.match(tripPersona.PERSONA, rule);
    assert.match(voice.VOICE, rule);
  }
  assert.match(tripPersona.PERSONA, /回数を理由に仮説を作らない/);
  assert.match(tripPersona.PERSONA, /引用の外で理由・気持ち・場所・人数・関係を補わない/);
  assert.match(tripPersona.PERSONA, /受け止め・仮説・締めの回には、新しい問いや選択肢を混ぜない/);
  assert.match(tripPersona.PERSONA, /毎回原文をかぎかっこで繰り返す必要はない/);
  assert.match(tripPersona.PERSONA, /evidence.sentenceとevidence.inner/);
  assert.match(tripPersona.PERSONA, /まず本人の原文を選び/);
  assert.match(tripPersona.PERSONA, /現地の朝・昼・夜を決めない/);
  assert.match(tripPersona.PERSONA, /番号は内部の印だけ/);
  assert.match(tripPersona.PERSONA, /古い聞き間違いを締めで再び持ち出さない/);
  assert.ok(persona.TALK_PERSONA.includes(voice.VOICE), "たとえ話も同じ話し方");
});

test("たとえ話のREMORI：答えを言わない・重いたとえと相談を受けない・本の中の言葉を引用しない、が書いてある", () => {
  const p = persona.TALK_PERSONA;
  for (const rule of ["あなたは答えを言わない", "重いたとえは使わない", "相談の相手ではない", "引用しない", "offer_question", "next_step", "「べき」「正しい」"]) {
    assert.ok(p.includes(rule), rule);
  }
  assert.ok(!p.includes("壊れかけた傘"), "社長の素材をそのまま使わない（傘は「考え方」の説明の1行だけ）");
});

test("段の進み方：段の回数をこえたらサーバーが次の段へ、天井に届いたら問いへ。REMORIは先へだけ進める", () => {
  assert.deepEqual(steps.stepForReply("metaphor", 1, 2), { step: "metaphor", forced: false });
  assert.deepEqual(steps.stepForReply("metaphor", 3, 4), { step: "bridge", forced: true });
  assert.deepEqual(steps.stepForReply("bridge", 2, 6), { step: "both", forced: true });
  assert.deepEqual(steps.stepForReply("both", 0, steps.MAX_USER_TURNS), { step: "choice", forced: true });
  assert.deepEqual(steps.stepForReply("choice", 5, 9), { step: "choice", forced: false });
  assert.equal(steps.acceptStep("metaphor", "bridge"), "bridge");
  assert.equal(steps.acceptStep("bridge", "choice"), "choice", "先へ飛ぶのはよい");
  assert.equal(steps.acceptStep("both", "bridge"), null, "戻らない");
  assert.equal(steps.acceptStep("both", "both"), null);
  assert.equal(steps.acceptStep("metaphor", "なにか"), null);
});

test("運営の合図：いまの段・やること・残りの回数・次の段の名前が入る。天井では問いを作って終える", () => {
  const g = steps.stepGuide("metaphor", 0, 1, false);
  assert.match(g, /1\. たとえ/);
  assert.match(g, /条件を1つだけ足して/);
  assert.match(g, /あと2回/);
  assert.match(g, /next_step（to: "bridge"）/);
  assert.match(steps.stepGuide("choice", 0, 8, true), /問いを作って終える/);
  assert.match(steps.stepGuide("both", 0, 5, true), /新しい段の最初の問い/);
});

// 見本A（設計の見本と同じ会話）
const OWN = ["物を大事にする人なんじゃない？", "それなら新しいのに替えるかな", "うーん、思い出があるなら持っておくかも", "たしかに。ずっと同じメンバーで行ってる", "どっちもかも。変わるのがちょっとこわい"];
const REMORI = ["同じメンバーで行くのは、思い出があるから？ それとも、これからも同じでいたいから？"];

test("問いの確かめ：2つの言葉は会話に出た言葉（片方は本人の言葉）で、問いに両方そのまま入り、答えや評価をふくまない", () => {
  const ok = steps.checkOffer({ sides: ["思い出", "これからも同じでいたい"], question: "思い出とこれからも同じでいたいに共通しているのは何だろう？", matches_pair: "reversed" }, OWN, [...OWN, ...REMORI]);
  assert.equal(ok.ok, true, ok.reason);
  assert.equal(ok.offer.pairOrder, null);
  assert.equal(steps.checkOffer({ sides: ["思い出", "これからも同じでいたい"], question: "思い出とこれからも同じでいたいに共通しているのは何だろう？", matches_pair: "neither" }, OWN, [...OWN, ...REMORI]).offer.pairOrder, null);
  const bad = (raw, why) => {
    const r = steps.checkOffer(raw, OWN, [...OWN, ...REMORI]);
    assert.equal(r.ok, false, why);
    return r.reason;
  };
  bad({ sides: ["思い出", "これからも同じでいたい"], question: "思い出と未来、どっちが大事？" }, "問いに言葉がそのまま入っていない");
  assert.match(bad({ sides: ["思い出", "これからも同じでいたい"], question: "「思い出」と「これからも同じでいたい」、どっちを選ぶべき？" }, "べき"), /評価/);
  assert.match(bad({ sides: ["自由", "安定"], question: "「自由」と「安定」、どっちを大事にしたい？" }, "会話に出ていない言葉"), /会話に出た言葉/);
  assert.match(bad({ sides: ["思い出", "これからも同じでいたい"], question: "「思い出」と「これからも同じでいたい」" }, "？で終わらない"), /？で終える/);
  assert.match(bad({ sides: ["思い出", "思い出"], question: "「思い出」と「思い出」、どっち？" }, "同じ言葉"), /同じ/);
  assert.match(bad({ sides: ["思い出", "これからも同じでいたい"].map((s) => s.repeat(3)), question: "x？" }, "長すぎる"), /2〜20字/);
  assert.match(bad({ sides: ["思い出", "別れ"], question: "「思い出」と「別れ」、どっちを大事にしたい？" }, "重い言葉"), /重い|会話/);
  // 本人の言葉が1つもない（REMORIの言葉だけ）
  const remoriOnly = steps.checkOffer({ sides: ["思い出があるから", "同じでいたいから"], question: "「思い出があるから」と「同じでいたいから」、どっちを大事にしたい？" }, ["うん"], [...REMORI, "うん"]);
  assert.equal(remoriOnly.ok, false);
  assert.match(remoriOnly.reason, /本人が言った言葉/);
});

test("本人が書きかえた問い：4〜80字。重い言葉の問いは持っていかない（命・お金の苦しさ・家族や恋人とのもめごと・心の不調も・10/22 Codexの見直し②）", () => {
  assert.equal(steps.checkOwnQuestion("  次の旅で、どっちの自分でいたい？ "), "次の旅で、どっちの自分でいたい？");
  assert.equal(steps.checkOwnQuestion("短い"), null);
  for (const heavy of ["別れたほうがいいのかな？", "死にたいときは、どうする？", "借金と旅行、どっちが先？", "離婚したほうが自由？", "うつのときの自分と、元気な自分"]) {
    assert.equal(steps.checkOwnQuestion(heavy), null, heavy);
  }
  const own = ["いまは借金を返すのでせいいっぱい", "旅は好き"];
  assert.equal(steps.checkOffer({ sides: ["借金を返す", "旅"], question: "「借金を返す」と「旅」、どっちを大事にしたい？", matches_pair: "same" }, own, own).ok, false, "REMORIの問いでも重い言葉は持っていかない");
});

test("たとえの種に、料理・食べもののたとえは入れない（REMORIの言葉の決まり）", () => {
  const seeds = shapes.SHAPES.flatMap((s) => s.seeds).join("／");
  assert.doesNotMatch(seeds, /カレー|料理|味|食べ|ごはん|レストラン/);
});

test("さそいの言葉は回数で回る（同じ言い回しを続けない）", () => {
  assert.notEqual(steps.inviteFor(0), steps.inviteFor(1));
  assert.equal(steps.inviteFor(0), steps.inviteFor(steps.INVITES.length));
});

test("いつ話すか：結んで7日たってから・1つの出来事に1回・24時間に1回・途中なら続き・「また今度」は7日後にさそい直す", () => {
  const ev = (id, daysAgo) => ({ id, boundAt: iso(NOW - daysAgo * DAY) });
  const row = (over) => ({ id: "t1", about_memory_id: "a", phase: "done", created_at: iso(NOW - 30 * DAY), ended_at: iso(NOW - 30 * DAY), ...over });
  assert.deepEqual(schedule.nextTalk([], [], NOW), { state: "none" });
  assert.deepEqual(schedule.nextTalk([ev("a", 3)], [], NOW), { state: "waiting", availableAt: iso(NOW + 4 * DAY) });
  assert.deepEqual(schedule.nextTalk([ev("a", 8)], [], NOW), { state: "ready", aboutId: "a", reuseTalkId: null });
  // いちばん新しく結んだ出来事から
  assert.equal(schedule.nextTalk([ev("a", 20), ev("b", 9)], [], NOW).aboutId, "b");
  // 話し終えた出来事は外す
  assert.deepEqual(schedule.nextTalk([ev("a", 20)], [row({})], NOW), { state: "none" });
  assert.equal(schedule.nextTalk([ev("a", 20), ev("b", 9)], [row({})], NOW).aboutId, "b");
  // 途中のたとえ話は続きから
  assert.deepEqual(schedule.nextTalk([ev("a", 20)], [row({ phase: "bridge", ended_at: null })], NOW), { state: "active", talkId: "t1" });
  // 24時間に1回まで
  const recent = row({ created_at: iso(NOW - 2 * 3_600_000), ended_at: iso(NOW - 3_600_000) });
  assert.deepEqual(schedule.nextTalk([ev("a", 20), ev("b", 9)], [recent], NOW), { state: "waiting", availableAt: iso(NOW + 22 * 3_600_000) });
  // 「また今度」：7日たつまでは待つ、たったら同じ行でさそい直す
  const declined = (days) => row({ phase: "declined", created_at: iso(NOW - days * DAY), ended_at: iso(NOW - days * DAY) });
  assert.equal(schedule.nextTalk([ev("a", 20)], [declined(2)], NOW).state, "waiting");
  assert.deepEqual(schedule.nextTalk([ev("a", 20)], [declined(8)], NOW), { state: "ready", aboutId: "a", reuseTalkId: "t1" });
});

test("形の選び方：手がかりの強い形を選びやすく、前の2回の形は避ける。重い話の出来事は手がかりにしない", () => {
  const roles = [event({ id: "a", axes: { role: "段取り役" } }), event({ id: "b", axes: { role: "任せる側" } })];
  const always = () => 0.999;
  const picked = new Set();
  for (let i = 0; i < 40; i++) picked.add(shapes.chooseShape(roles, [], () => i / 40).key);
  assert.ok(picked.has("faces"), "役まわりがちがう2つの旅では「相手によって変わる自分」が出る");
  assert.notEqual(shapes.chooseShape(roles, ["faces"], always).key, "faces", "前回の形は避ける");
  for (let i = 0; i < 40; i++) {
    const key = shapes.chooseShape(roles, ["faces", "keep"], () => i / 40).key;
    assert.ok(key !== "faces" && key !== "keep", "前の2回の形は避ける");
  }
  const heavy = [event({ id: "a", heavy: true, axes: { role: "段取り役" } }), event({ id: "b", heavy: true, axes: { role: "任せる側" } })];
  assert.equal(shapes.SHAPES.find((s) => s.key === "faces").weight(heavy), 0, "重い話の出来事の役まわりは使わない");
  assert.ok(shapes.SHAPES.find((s) => s.key === "keep").weight([]) > 0, "材料が少なくても選べる形がある");
});

test("REMORIの底の材料：本人の言い直しと、本人の言葉を引用した仮説の文は入れない（名前だけ・10/22 Codexの見直し⑧）", async () => {
  MOCKS["../clients"].supabase.from = () => {
    const q = {
      select() { return q; },
      eq() { return q; },
      in() {
        return Promise.resolve({ error: null, data: [
          { id: "a", title: "夏の山", start_date: "2026-08-01", companions: "friends", recipes: { created_at: "2026-08-10T00:00:00Z" },
            trip_cards: { card: { summary: "", best_moment: "", happening: "", keep_reason: "", quotes: [], axes: null, confirmed_self: { label: "朝日同好会", sentence: "「黙ってても通じる」って言ってたね", reaction: "yes", own_words: "" } } } },
          { id: "b", title: "冬の旅", start_date: "2026-12-01", companions: "solo", recipes: [{ created_at: "2026-12-10T00:00:00Z" }],
            trip_cards: [{ card: { summary: "", best_moment: "", happening: "", keep_reason: "", quotes: [], axes: null, confirmed_self: { label: "x", sentence: "y", reaction: "partly", own_words: "ほんとは一人になりたかった" } } }] },
          { id: "c", title: "まだ結んでいない旅", start_date: null, companions: null, recipes: null, trip_cards: null },
          { id: "d", title: "記録の整理を待つ旅", start_date: null, companions: null, recipes: { created_at: "2026-12-12T00:00:00Z" }, trip_cards: [] },
        ] });
      },
    };
    return q;
  };
  const events = await talk.loadEvents("owner");
  assert.deepEqual(events.map((e) => e.id), ["a", "b", "d"], "結んでいない旅は覚えていない");
  assert.deepEqual(events.map((e) => e.cardReady), [true, true, false], "記録カードのない旅はAIを呼ぶ準備ができていない");
  assert.equal(events[0].confirmedSelf, "「朝日同好会」という姿に、本人が「合ってる」と答えた");
  assert.equal(events[1].confirmedSelf, null);
  const text = shapes.materialLines({ shape: "keep", aboutId: "a", previous: null, avoid: [] }, events).join("\n");
  assert.doesNotMatch(text, /黙ってても通じる|一人になりたかった/);
  MOCKS["../clients"].supabase.from = undefined;
});

test("材料の行：重い話の出来事は中身を出さない・記録の整理は「本人に未確認」・前の問いはどちら寄りかだけ（答えの中身は出さない）", () => {
  const events = [
    event({ id: "a", title: "夏の山", keepReason: "みんなで黙って朝日を見た時間", axes: { role: "段取り役", valued: "わからない" }, confirmedSelf: "「朝日同好会」（…）※本人が「合ってる」と答えた" }),
    event({ id: "b", title: "冬の旅", boundAt: iso(NOW - 40 * DAY), heavy: true, keepReason: "最後かもしれない旅" }),
  ];
  const seed = { shape: "keep", aboutId: "a", previous: { question: "「同じ場所」と「新しい場所」、どっちを大事にしたい？", sides: ["同じ場所", "新しい場所"], leaning: "b", answeredIn: "夏の山" }, avoid: ["ほつれたお守り"] };
  const text = shapes.materialLines(seed, events).join("\n");
  assert.match(text, /持ち続けるもの/);
  assert.match(text, /みんなで黙って朝日を見た時間/);
  assert.match(text, /本人に未確認/);
  assert.match(text, /役まわり「段取り役」/);
  assert.doesNotMatch(text, /大事にしたもの「わからない」/, "分からない物差しは出さない");
  assert.doesNotMatch(text, /「冬の旅」/, "本人が話題にしていない昔のカードを渡さない");
  assert.match(shapes.materialLines({ ...seed, aboutId: "b" }, events).join("\n"), /「冬の旅」.*重い話が出た出来事。中身にはふれない/);
  assert.doesNotMatch(text, /最後かもしれない旅/);
  assert.match(text, /「新しい場所」寄り/);
  assert.match(text, /答えの中身は言わない/);
  assert.match(text, /ほつれたお守り/);
});

test("1029_05：REMORIの底は話題のカード1つとノートを読み、全カードや未確認の変化を足さない", () => {
  const events = [
    event({ id: "a", title: "春の京都", date: "2026-04-01", boundAt: iso(NOW - 200 * DAY), axes: { role: "段取り役" } }),
    event({ id: "b", title: "夏の山", date: "2026-08-01", boundAt: iso(NOW - 100 * DAY), axes: { role: "任せる側" } }),
    event({ id: "c", title: "秋の海", date: "2026-10-01", boundAt: iso(NOW - 30 * DAY), axes: { role: "任せる側" }, heavy: true }),
    event({ id: "d", title: "冬の旅", date: "2026-12-01", boundAt: iso(NOW - 10 * DAY), axes: { role: "段取り役" } }),
  ];
  const overview = {
    tendencies: [{ text: "誰と行っても、写真係になっている", trips: ["春の京都", "夏の山"] }, { text: "1回だけのこと", trips: ["春の京都"] }],
    noteChanges: ["前は段取り役、最近は任せる側なのかも"],
    found: ["前は「決めておく」寄りだったけど、「冬の旅」では「まかせる」寄りなのかも"],
  };
  const text = shapes.materialLines({ shape: "faces", aboutId: "b", previous: null, avoid: [] }, events, overview).join("\n");
  assert.match(text, /覚えている範囲だけから話す/);
  assert.match(text, /「夏の山」（2026-08-01/);
  assert.doesNotMatch(text, /「春の京都」（2026-04-01|秋の海/);
  assert.match(text, /ぼくが気づいていること（どれも仮説で、本人に未確認/);
  assert.match(text, /くり返し出ていること（記憶ノート）：誰と行っても、写真係になっている（「春の京都」・「夏の山」）/);
  assert.doesNotMatch(text, /1回だけのこと/, "2つ以上の出来事に出ていないものは、くり返しとして渡さない");
  assert.doesNotMatch(text, /変わってきたこと（記憶ノート）：前は段取り役/);
  assert.match(text, /持っていった問いの答えから：前は「決めておく」寄り/);
  assert.doesNotMatch(text, /記録の整理のちがい/, "未参照のカードとの比較を足さない");
  assert.doesNotMatch(text, /「秋の海」→|→「秋の海」/);
  const many = Array.from({ length: 15 }, (_, i) => event({ id: `e${i}`, title: `旅${i}`, date: `2026-01-${String(i + 1).padStart(2, "0")}`, boundAt: iso(NOW - (30 - i) * DAY) }));
  const long = shapes.materialLines({ shape: "keep", aboutId: "e14", previous: null, avoid: [] }, many).join("\n");
  assert.match(long, /話題にしている思い出/);
  assert.match(long, /「旅14」/);
  assert.doesNotMatch(long, /「旅0」/);
  assert.match(persona.TALK_PERSONA, /これまでの出来事をまとめて見ます/);
  assert.match(persona.TALK_PERSONA, /1つの思い出だけの話で終わらせない/);
});

test("変化の見つけ方：同じ形の問いの答えが前とちがえば変化の候補・同じなら選びつづけている・同じ形を2回なら、くり返し考えている。ちがう形どうしは比べない", () => {
  let n = 0;
  const rec = (over) => ({ id: `q${++n}`, shape: "plan", sides: ["決めておく", "まかせる"], pairOrder: "same", leaning: null, answeredAt: null, eventTitle: null, ...over });
  const shift = changes.findChanges([
    rec({ leaning: "a", answeredAt: "2026-11-01", eventTitle: "秋の旅" }),
    rec({ leaning: "b", answeredAt: "2026-12-01", eventTitle: "冬の旅" }),
  ]);
  assert.equal(shift[0].kind, "shift");
  assert.equal(shift[0].text, "前は「決めておく」寄りだったけど、「冬の旅」では「まかせる」寄りなのかも");
  assert.ok(shift.some((c) => c.kind === "repeat"));
  const steady = changes.findChanges([rec({ leaning: "a", answeredAt: "2026-11-01" }), rec({ leaning: "a", answeredAt: "2026-12-01" })]);
  assert.equal(steady[0].kind, "steady");
  assert.match(steady[0].text, /「決めておく」を選んでいるのかも/);
  const mixed = changes.findChanges([rec({ leaning: "a", answeredAt: "2026-11-01" }), rec({ shape: "faces", sides: ["合わせる", "そのまま"], leaning: "b", answeredAt: "2026-12-01" })]);
  assert.deepEqual(mixed, [], "ちがう形どうしは比べない");
  assert.deepEqual(changes.findChanges([rec({ leaning: "unclear", answeredAt: "2026-11-01" }), rec({ leaning: "a", answeredAt: "2026-12-01" })]).filter((c) => c.kind !== "repeat"), [], "分からない答えとは比べない");
  // 問いの2つの言葉の並びが逆でも、形のどちら側かでくらべる（10/22 Codexの見直し③）
  const reversedSame = changes.findChanges([
    rec({ leaning: "a", answeredAt: "2026-11-01" }),
    rec({ sides: ["その場で決めたい", "先に決めたい"], pairOrder: "reversed", leaning: "b", answeredAt: "2026-12-01" }),
  ]);
  assert.equal(reversedSame[0].kind, "steady", "前も今回も『決めておく』側");
  const reversedShift = changes.findChanges([
    rec({ leaning: "a", answeredAt: "2026-11-01" }),
    rec({ sides: ["その場で決めたい", "先に決めたい"], pairOrder: "reversed", leaning: "a", answeredAt: "2026-12-01", eventTitle: "冬の旅" }),
  ]);
  assert.equal(reversedShift[0].text, "前は「決めておく」寄りだったけど、「冬の旅」では「その場で決めたい」寄りなのかも");
  // 形との対応が分からない問い（本人が書きかえた問いなど）とは、くらべない（「どっちも」でも・2回目の見直し③）
  assert.deepEqual(changes.findChanges([rec({ leaning: "a", answeredAt: "2026-11-01" }), rec({ pairOrder: null, leaning: "b", answeredAt: "2026-12-01" })]).filter((c) => c.kind !== "repeat"), []);
  assert.deepEqual(changes.findChanges([rec({ leaning: "a", answeredAt: "2026-11-01" }), rec({ pairOrder: null, leaning: "both", answeredAt: "2026-12-01" })]).filter((c) => c.kind !== "repeat"), []);
});

test("問いを持っていく：問いを先に残してから終える。問いの保存が失敗したら終えない（送り直せる）。送り直しは同じたとえ話の問いを置きかえる", async () => {
  const offer = { sides: ["思い出", "これから"], question: "「思い出」と「これから」、どっちを大事にしたい？", pairOrder: "same" };
  const t = { id: "t1", owner_id: "owner", seed: { shape: "keep" }, state: { offer }, updated_at: "u0" };
  const calls = [];
  let failUpsert = true;
  MOCKS["../clients"].supabase.from = (table) => {
    const q = {
      upsert(row, opts) { calls.push(["upsert", table, row, opts]); return Promise.resolve({ error: failUpsert ? new Error("DB障害") : null }); },
      delete() { calls.push(["delete", table]); return q; },
      update(patch) { calls.push(["update", table, patch]); return q; },
      eq() { return q; },
      is() { return Promise.resolve({ error: null }); },
      select() { return Promise.resolve({ data: [{ ...t, ...calls.at(-1)[2] }], error: null }); },
    };
    return q;
  };
  await assert.rejects(talk.finishTalk(t, "keep", null));
  assert.ok(!calls.some((c) => c[0] === "update"), "問いを残せなかったら、たとえ話を終えない");
  failUpsert = false;
  calls.length = 0;
  assert.equal(await talk.finishTalk(t, "keep", null), steps.CLOSINGS.keep);
  assert.deepEqual(calls[0].slice(0, 2), ["upsert", "carried_questions"]);
  assert.deepEqual(calls[0][3], { onConflict: "talk_id" });
  assert.equal(calls[0][2].pair_order, "same");
  assert.deepEqual(calls[1].slice(0, 2), ["update", "kizuki_talks"]);
  calls.length = 0;
  await talk.finishTalk(t, "rewrite", "次の旅で、どっちの自分でいたい？");
  assert.equal(calls[0][2].pair_order, null, "本人が書きかえた問いは、形との対応をくらべに使わない");
  assert.equal(calls[0][2].own_words, true);
  calls.length = 0;
  assert.equal(await talk.finishTalk(t, "skip", null), steps.CLOSINGS.skip);
  assert.deepEqual(calls[0].slice(0, 2), ["update", "kizuki_talks"], "「今回はいい」は、先にたとえ話を終える");
  assert.deepEqual(calls[1], ["delete", "carried_questions"], "終えられたあとで、前に残した問いを消す");
  MOCKS["../clients"].supabase.from = undefined;
});

test("道具の入力：段は先の3つだけ・問いの言葉は2つ", () => {
  assert.equal(tools.NextStepInput.safeParse({ to: "bridge", heard: "" }).success, true);
  assert.equal(tools.NextStepInput.safeParse({ to: "metaphor", heard: "" }).success, false);
  assert.equal(tools.OfferInput.safeParse({ sides: ["a", "b", "c"], question: "?" }).success, false);
  assert.deepEqual(tools.TALK_TOOLS.map((t) => t.name), ["next_step", "offer_question"]);
});

test("画面の会話：さそい・本人とREMORIの発言・問いのカード・終わりの言葉。作り直しの合図は本人の発言として出さない", () => {
  const offer = { sides: ["思い出", "これから"], question: "「思い出」と「これから」、どっちを大事にしたい？" };
  const messages = [
    { role: "user", content: [{ type: "text", text: "いいよ" }] },
    { role: "assistant", content: [{ type: "text", text: "ぼくの紐がほつれてたら、どう思う？" }] },
    { role: "user", content: [{ type: "text", text: "大事にしてるんだと思う" }] },
    { role: "assistant", content: [{ type: "text", text: "問いを1つ作ったよ。" }, { type: "tool_use", id: "x", name: "offer_question", input: {} }] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "x", content: `${talk.REDO_PREFIX}作り直す` }] },
    { role: "assistant", content: [{ type: "tool_use", id: "y", name: "offer_question", input: offer }] },
  ];
  const t = { state: { invite: "ねえ、ちょっと変なたとえ話してもいい？", turns: {}, total: 2, heard: [], offer }, messages, phase: "done", outcome: { offer, choice: "keep", question: offer.question } };
  const items = talk.talkItems(t);
  assert.deepEqual(items.map((i) => i.kind), ["remori", "me", "remori", "me", "remori", "offer", "remori"]);
  assert.equal(items.at(-1).text, steps.CLOSINGS.keep);
  assert.deepEqual(talk.talkLines(messages).own, ["いいよ", "大事にしてるんだと思う"]);
  const skipped = talk.talkItems({ ...t, outcome: { offer, choice: "skip", question: null } });
  assert.equal(skipped.at(-1).text, steps.CLOSINGS.skip);
  const noOffer = talk.talkItems({ ...t, state: { ...t.state, offer: undefined }, outcome: { offer: null, choice: null, question: null } });
  assert.equal(noOffer.at(-1).text, steps.CLOSINGS.noOffer);
});

// ---------- 実際の /api/talk（AIとDBだけ差し替える） ----------

const history = await load("../cooking/history.ts");
const signalsModule = await load("../cooking/signals.ts");
const turnModule = await load("../cooking/turn.ts");

// AIの返事を順に返す、にせのAI。requests に送った中身を残す
function fakeAi(replies) {
  const requests = [];
  const anthropic = { beta: { messages: { stream: (input) => {
    requests.push(input);
    const reply = replies.shift();
    assert.ok(reply, "AIを想定より多く呼んだ");
    const text = reply.filter((b) => b.type === "text").map((b) => b.text).join("");
    return {
      on: (_event, callback) => { for (const ch of text) callback(ch); },
      finalMessage: async () => ({ content: reply.map((b) => ({ ...b })), stop_reason: reply.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn" }),
    };
  } } } };
  return { anthropic, requests };
}

async function talkRoute({ talk: first, replies }) {
  const ai = fakeAi(replies);
  const db = { talk: structuredClone(first), finished: null, saves: 0 };
  const fakeTalk = {
    ...talk,
    loadTalk: async () => (db.loadHook ? db.loadHook(structuredClone(db.talk)) : structuredClone(db.talk)),
    startTalk: async () => structuredClone(db.talk),
    talkStatus: async () => ({ state: "active", talkId: db.talk.id }),
    saveTalk: async (_t, patch) => { db.saves++; db.talk = { ...db.talk, ...structuredClone(patch), updated_at: `u${db.saves}` }; return db.talk; },
    finishTalk: async (_t, choice, own) => { db.finished = { choice, own }; return choice === "skip" ? steps.CLOSINGS.skip : steps.CLOSINGS.keep; },
  };
  const mocks = {
    "@/lib/server/cooking/hypothesis-note": { loadHypothesisNote: async () => null },
    "@/lib/server/cooking/memory-layers": { hypothesisContext: () => "" },
    zod: await import("zod"),
    "@/lib/server/clients": { anthropic: ai.anthropic, MODEL: "mock" },
    "@/lib/server/usage": { logUsage: async () => {} },
    "@/lib/server/api": {
      jsonError: (status, error, errorCode) => Response.json({ error, errorCode }, { status }),
      parseBody: async (request, schema) => schema.safeParse(await request.json()),
    },
    "@/lib/server/auth": { currentUser: async () => ({ id: "owner" }) },
    "@/lib/server/remori": { openedFromRemori: async () => true },
    "@/lib/server/cooking/history": history,
    "@/lib/server/cooking/signals": signalsModule,
    "@/lib/server/cooking/turn": turnModule,
    "@/lib/server/cooking/reply-check": replyCheck,
    "@/lib/server/kizuki/persona": persona,
    "@/lib/server/kizuki/shapes": shapes,
    "@/lib/server/kizuki/steps": steps,
    "@/lib/server/kizuki/tools": tools,
    "@/lib/server/kizuki/talk": fakeTalk,
    "@/lib/server/locks": { acquireLock: async () => "token", releaseLock: async () => {} },
    "@/lib/server/limits": { aiLimitReached: async () => null, AI_LIMIT_MESSAGES: {} },
    "@/lib/server/log": { logError: (label, error) => console.error(label, error) },
  };
  const source = await readFile(path.resolve(here, "../../../app/api/talk/route.ts"), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = new SourceTextModule(output);
  await mod.link(async (specifier) => {
    assert.ok(specifier in mocks, `想定外の依存: ${specifier}`);
    return synthetic(mocks[specifier]);
  });
  await mod.evaluate();
  const post = async (body) => {
    const res = await mod.namespace.POST(new Request("https://remori.jp/api/talk", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
    const type = res.headers.get("content-type") ?? "";
    if (!type.includes("ndjson")) return { status: res.status, json: await res.json() };
    const events = (await res.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l));
    return { status: res.status, events };
  };
  return { post, db, requests: ai.requests };
}

const TALK_ID = "11111111-1111-4111-8111-111111111111";
const baseTalk = (over = {}) => ({
  id: TALK_ID, owner_id: "owner", about_memory_id: "m1",
  seed: { memoryVersion: 2, shape: "keep", aboutId: "m1", material: ["# このたとえ話の材料", "- 形：持ち続けるもの"], previous: null, avoid: [] },
  phase: "invite", state: { invite: "ねえ、ちょっと変なたとえ話してもいい？", turns: {}, total: 0, heard: [] },
  messages: [], outcome: null, created_at: "c", updated_at: "u0", ended_at: null, ...over,
});
const opening = [{ role: "user", content: [{ type: "text", text: "いいよ" }] }, { role: "assistant", content: [{ type: "text", text: "たとえ" }] }];

test("/api/talk：「いいよ」でたとえが始まる（材料と合図をREMORIに渡し、最初のたとえを覚えておく）", async () => {
  const { post, db, requests } = await talkRoute({ talk: baseTalk(), replies: [[{ type: "text", text: "ぼくの紐がほつれてボロボロでも持ち歩く人がいたら、どう思う？" }]] });
  const res = await post({ kind: "accept", talkId: TALK_ID });
  assert.deepEqual(res.events.map((e) => e.t).filter((t) => t !== "text"), ["step", "done"]);
  assert.equal(db.talk.phase, "metaphor");
  assert.equal(db.talk.state.total, 1);
  assert.equal(db.talk.state.turns.metaphor, 1);
  assert.match(db.talk.state.firstLine, /ぼくの紐/);
  assert.equal(requests[0].system[0].text, persona.TALK_PERSONA);
  assert.match(requests[0].system[1].text, /持ち続けるもの/);
  assert.match(requests[0].messages.at(-1).content, /運営からの合図.*1\. たとえ/);
  assert.deepEqual(requests[0].messages.at(-2), { role: "user", content: [{ type: "text", text: "いいよ" }] });
});

test("/api/talk：REMORIが next_step を呼ぶと段が進み、本人の一言はそのまま照合できたものだけ残る。次の返事は道具の結果として渡す", async () => {
  const start = baseTalk({ phase: "metaphor", state: { invite: "x", turns: { metaphor: 2 }, total: 2, heard: [] }, messages: opening });
  const { post, db, requests } = await talkRoute({ talk: start, replies: [
    [{ type: "text", text: "替えるって言ったのに、思い出があると持っておくんだ。それって、きみの旅にもある？" }, { type: "tool_use", id: "s1", name: "next_step", input: { to: "bridge", heard: "思い出があるなら持っておくかも" } }],
    [{ type: "text", text: "同じメンバーなんだね。" }],
  ] });
  const res = await post({ kind: "message", talkId: TALK_ID, text: "うーん、思い出があるなら持っておくかも" });
  assert.ok(res.events.some((e) => e.t === "step" && e.phase === "bridge"));
  assert.equal(db.talk.phase, "bridge");
  assert.deepEqual(db.talk.state.heard, [{ step: "metaphor", words: "うーん、思い出があるなら持っておくかも" }]);
  await post({ kind: "message", talkId: TALK_ID, text: "たしかに。ずっと同じメンバーで行ってる" });
  assert.deepEqual(requests[1].messages.at(-2).content, [{ type: "tool_result", tool_use_id: "s1", content: "たしかに。ずっと同じメンバーで行ってる" }]);
  assert.match(requests[1].messages.at(-1).content, /2\. じぶんへ/);
});

test("/api/talk：段の回数をこえたら、REMORIが呼ばなくてもサーバーが次の段へ進める", async () => {
  const start = baseTalk({ phase: "metaphor", state: { invite: "x", turns: { metaphor: 3 }, total: 3, heard: [] }, messages: opening });
  const { post, db, requests } = await talkRoute({ talk: start, replies: [[{ type: "text", text: "それって、きみの旅にもある？" }]] });
  await post({ kind: "message", talkId: TALK_ID, text: "大事にする人だと思う" });
  assert.equal(db.talk.phase, "bridge");
  assert.equal(db.talk.state.turns.metaphor, 4);
  assert.match(requests[0].messages.at(-1).content, /2\. じぶんへ.*新しい段の最初の問い/);
});

test("/api/talk：問いが会話の言葉から作られていなければ1回だけ作り直してもらい、よければカードを見せる。持っていくを押すと終わる", async () => {
  const messages = [
    ...opening,
    { role: "user", content: [{ type: "text", text: "うーん、思い出があるなら持っておくかも" }] },
    { role: "assistant", content: [{ type: "text", text: "同じメンバーで行くのは、思い出があるから？ それとも、これからも同じでいたいから？" }] },
  ];
  const start = baseTalk({ phase: "both", state: { invite: "x", turns: { metaphor: 3, bridge: 2, both: 1 }, total: 6, heard: [] }, messages });
  const good = { sides: ["思い出", "これからも同じでいたい"], question: "思い出とこれからも同じでいたいに共通しているのは何だろう？", matches_pair: "reversed" };
  const { post, db, requests } = await talkRoute({ talk: start, replies: [
    [{ type: "text", text: "どっちも、きみのなんだね。問いを1つ作ったよ。答えは、次の旅のときでいい。" }, { type: "tool_use", id: "o1", name: "offer_question", input: { sides: ["自由", "安定"], question: "「自由」と「安定」、どっちを大事にしたい？", matches_pair: "same" } }],
    [{ type: "tool_use", id: "o2", name: "offer_question", input: good }],
  ] });
  const res = await post({ kind: "message", talkId: TALK_ID, text: "どっちもかも。変わるのがちょっとこわい" });
  const offer = res.events.find((e) => e.t === "offer");
  assert.ok(offer, JSON.stringify(res.events.filter((e) => e.t !== "text")));
  assert.deepEqual({ question: offer.question, sides: offer.sides }, { question: good.question, sides: good.sides });
  assert.equal(db.talk.state.offer.pairOrder, null);
  assert.ok(res.events.findIndex((e) => e.t === "offer") > res.events.findIndex((e) => e.t === "text"), `カードは保存できてから送る ${JSON.stringify(res.events.map((e) => e.t))}`);
  assert.equal(db.talk.phase, "choice");
  assert.equal(db.talk.state.retried, true);
  assert.equal(requests.length, 2);
  assert.ok(requests[1].messages.at(-2).content[0].content.startsWith(`${talk.REDO_PREFIX}2つの言葉は、会話に出た言葉から作る`));
  assert.ok(!talk.talkItems(db.talk).some((i) => i.kind === "me" && i.text.startsWith(talk.REDO_PREFIX)), "作り直しの合図は画面に出さない");
  const carried = await post({ kind: "carry", talkId: TALK_ID, choice: "keep" });
  assert.equal(carried.json.text, steps.CLOSINGS.keep);
  assert.deepEqual(db.finished, { choice: "keep", own: null });
});

test("/api/talk：作り直しても問いができなければ、問いなしで終える（無理に作らない）", async () => {
  const start = baseTalk({ phase: "choice", state: { invite: "x", turns: { metaphor: 3, bridge: 2, both: 2 }, total: 8, heard: [] }, messages: opening });
  const bad = { type: "tool_use", id: "o1", name: "offer_question", input: { sides: ["自由", "安定"], question: "「自由」と「安定」、どっち？" } };
  const { post, db } = await talkRoute({ talk: start, replies: [[bad], [{ ...bad, id: "o2" }]] });
  const res = await post({ kind: "message", talkId: TALK_ID, text: "うーん" });
  assert.ok(res.events.some((e) => e.t === "closing" && e.v === steps.CLOSINGS.noOffer));
  assert.equal(db.talk.phase, "done");
  assert.deepEqual(db.talk.outcome, { offer: null, choice: null, question: null });
});

test("/api/talk：さそいは「また今度」で閉じ、自分の言葉の問いは4〜80字。問いができる前の「持っていく」と、問いを見せたあとの発言は受けない", async () => {
  const { post, db } = await talkRoute({ talk: baseTalk(), replies: [] });
  assert.equal((await post({ kind: "carry", talkId: TALK_ID, choice: "keep" })).status, 409);
  const declined = await post({ kind: "decline", talkId: TALK_ID });
  assert.equal(declined.json.text, steps.CLOSINGS.declined);
  assert.equal(db.talk.phase, "declined");
  const offer = { sides: ["思い出", "これから"], question: "「思い出」と「これから」、どっちを大事にしたい？" };
  const atChoice = await talkRoute({ talk: baseTalk({ phase: "choice", state: { invite: "x", turns: {}, total: 7, heard: [], offer } }), replies: [] });
  assert.equal((await atChoice.post({ kind: "carry", talkId: TALK_ID, choice: "rewrite", text: "短い" })).status, 400);
  assert.equal((await atChoice.post({ kind: "message", talkId: TALK_ID, text: "まだ話したい" })).status, 409, "問いを見せたあとは話さない");
  await atChoice.post({ kind: "carry", talkId: TALK_ID, choice: "rewrite", text: "次の旅で、どっちの自分でいたい？" });
  assert.deepEqual(atChoice.db.finished, { choice: "rewrite", own: "次の旅で、どっちの自分でいたい？" });
});

test("/api/talk：問いの段でREMORIが道具を呼ばずに文だけ返したら、合図の行を置いて1回だけ作り直してもらう（合図は画面に出さない）", async () => {
  const start = baseTalk({ phase: "both", state: { invite: "x", turns: { metaphor: 3, bridge: 2, both: 2 }, total: 7, heard: [] }, messages: [
    ...opening,
    { role: "user", content: [{ type: "text", text: "うーん、思い出があるなら持っておくかも" }] },
    { role: "assistant", content: [{ type: "text", text: "同じメンバーで行くのは、思い出があるから？ それとも、これからも同じでいたいから？" }] },
  ] });
  const good = { sides: ["思い出", "これからも同じでいたい"], question: "思い出とこれからも同じでいたいに共通しているのは何だろう？", matches_pair: "reversed" };
  const { post, db, requests } = await talkRoute({ talk: start, replies: [
    [{ type: "text", text: "どっちも、きみのなんだね。" }],
    [{ type: "tool_use", id: "o1", name: "offer_question", input: good }],
  ] });
  const res = await post({ kind: "message", talkId: TALK_ID, text: "どっちもかも" });
  assert.ok(res.events.some((e) => e.t === "offer"));
  assert.match(requests[0].messages.at(-1).content, /天井に届いたので、この返事で問いを作って終える/, "8回目は問いの段");
  assert.ok(requests[1].messages.at(-2).content[0].text.startsWith(talk.REDO_PREFIX));
  assert.equal(db.talk.phase, "choice");
  assert.ok(!talk.talkItems(db.talk).some((i) => i.kind === "me" && i.text.startsWith(talk.REDO_PREFIX)));
});

test("/api/talk：鍵を取るまでのあいだに、ほかの返事が書かれていたら、AIを呼ばずに止める", async () => {
  const route = await talkRoute({ talk: baseTalk({ phase: "metaphor", state: { invite: "x", turns: { metaphor: 1 }, total: 1, heard: [] }, messages: opening }), replies: [] });
  let reads = 0;
  route.db.loadHook = (t) => (++reads > 1 ? { ...t, updated_at: "u-other" } : t);
  const res = await route.post({ kind: "message", talkId: TALK_ID, text: "大事にする人だと思う" });
  assert.equal(res.status, 409);
  assert.equal(route.requests.length, 0);
});

test("記憶ノートの文章は、本の中の言葉・かぎかっこ・重い言葉・重い話の出来事にふれるものを外してから材料にする（10/22 Codexの2回目の見直し②）", () => {
  const events = [
    event({ id: "a", title: "夏の山", bookWords: ["黙ってても通じるのがいちばん楽", "朝日同好会"] }),
    event({ id: "b", title: "冬の旅", heavy: true }),
  ];
  const raw = {
    tendencies: [
      { text: "誰と行っても、写真係になっているのかも", trips: ["夏の山", "春の京都"] },
      { text: "黙ってても通じるのがいちばん楽な相手を選んでいるのかも", trips: ["夏の山", "春の京都"] },
      { text: "「楽しい」をよく言う", trips: ["夏の山", "春の京都"] },
      { text: "離婚のあと、ひとりの時間を大事にしているのかも", trips: ["夏の山", "春の京都"] },
      { text: "ひとりで歩く時間が増えているのかも", trips: ["冬の旅", "夏の山"] },
    ],
    noteChanges: ["前は段取り役、最近は任せる側なのかも", "冬の旅から、静かな場所を選ぶようになったのかも", "借金を返してから旅が増えた"],
    found: ["前は「決めておく」寄りだったけど、この前は「まかせる」寄りなのかも"],
  };
  const safe = shapes.safeOverview(raw, events);
  assert.deepEqual(safe.tendencies.map((t) => t.text), ["誰と行っても、写真係になっているのかも"]);
  assert.deepEqual(safe.noteChanges, [], "重い話の旅があるあいだは、根拠の旅が分からない「変わってきたこと」を使わない（3回目の見直し②）");
  const light = shapes.safeOverview(raw, [events[0]]);
  assert.deepEqual(light.noteChanges, ["前は段取り役、最近は任せる側なのかも", "冬の旅から、静かな場所を選ぶようになったのかも"], "重い話の旅がなければ、引用・重い言葉をふくむものだけ外す");
  assert.deepEqual(safe.found, raw.found, "持っていった問いの言葉（REMORIの底で本人が選んだもの）はそのまま");
});

test("/api/talk：「持っていく」も鍵を取ってから読み直す。先に押された1回が終えていたら、問いを変えずに止める（10/22 Codexの2回目の見直し①）", async () => {
  const offer = { sides: ["思い出", "これから"], question: "「思い出」と「これから」、どっちを大事にしたい？", pairOrder: "same" };
  const route = await talkRoute({ talk: baseTalk({ phase: "choice", state: { invite: "x", turns: {}, total: 7, heard: [], offer } }), replies: [] });
  let reads = 0;
  route.db.loadHook = (t) => (++reads > 1 ? { ...t, phase: "done", updated_at: "u-other" } : t);
  const res = await route.post({ kind: "carry", talkId: TALK_ID, choice: "skip" });
  assert.equal(res.status, 409);
  assert.equal(route.db.finished, null, "問いを消さない");
});

test("「今回はいい」：たとえ話を終えられなかった送信（ほかの送信が先に終えた）は、問いを消さない", async () => {
  const offer = { sides: ["思い出", "これから"], question: "「思い出」と「これから」、どっちを大事にしたい？", pairOrder: "same" };
  const calls = [];
  MOCKS["../clients"].supabase.from = (table) => {
    const q = {
      delete() { calls.push(["delete", table]); return q; },
      update(patch) { calls.push(["update", table, patch]); return q; },
      eq() { return q; },
      is() { return Promise.resolve({ error: null }); },
      select() { return Promise.resolve({ data: [], error: null }); },
    };
    return q;
  };
  assert.equal(await talk.finishTalk({ id: "t1", owner_id: "owner", seed: { shape: "keep" }, state: { offer }, updated_at: "old" }, "skip", null), null);
  assert.ok(!calls.some((c) => c[0] === "delete"));
  MOCKS["../clients"].supabase.from = undefined;
});

test("持っていった問いとして使うのは、たとえ話が「持っていく」で終わった問いだけ（終える前の行・「今回はいい」の消し残しは、次の旅で聞かない・4回目の見直し）", async () => {
  const row = (question, talkMark) => ({ id: question, question, sides: ["a", "b"], kizuki_talks: talkMark });
  const rows = [
    row("持っていった問い？", { phase: "done", outcome: { question: "持っていった問い？" } }),
    row("今回はいいの消し残し？", { phase: "done", outcome: { question: null } }),
    row("終える前に残した問い？", { phase: "choice", outcome: null }),
    row("書きかえる前の問い？", [{ phase: "done", outcome: { question: "書きかえたあとの問い？" } }]),
    row("たとえ話が消えた問い？", null),
  ];
  assert.deepEqual(talk.carriedByTalk(rows).map((r) => r.question), ["持っていった問い？"]);

  const updates = [];
  MOCKS["../clients"].supabase.from = () => {
    let filters = {};
    const q = {
      select() { return q; },
      eq(k, v) { filters[k] = v; return k === "asked_memory_id" ? Promise.resolve({ data: [], error: null }) : q; },
      is(k) { filters[k] = null; return q; },
      // 使わない行が10よりたくさんあっても、その奥の持っていった問いを見つける
      order() { return Promise.resolve({ data: [...Array.from({ length: 12 }, () => rows[1]), rows[2], rows[0]], error: null }); },
      update(patch) { updates.push(patch); return { eq: () => ({ is: () => ({ select: () => Promise.resolve({ data: [{ id: "x" }], error: null }) }) }) }; },
    };
    return q;
  };
  const claimed = await talk.claimCarriedQuestion("owner", "trip");
  assert.equal(claimed.question, "持っていった問い？", "消し残し・終える前の行は飛ばして、持っていった問いを聞く");
  assert.deepEqual(updates, [{ asked_memory_id: "trip" }]);
  MOCKS["../clients"].supabase.from = undefined;
});

// ---------- 変化の確かめ（本人の名前は、いちばん最初の設定で聞く・10/22 社長） ----------

test("変化の確かめ：候補には鍵がつき、新しい答えが増えると別の鍵になる。「違う」と答えた候補は外し、「合ってる」はしるしをつける", () => {
  const rec = (id, over) => ({ id, shape: "plan", sides: ["決めておく", "まかせる"], pairOrder: "same", leaning: "a", answeredAt: "2026-11-01", eventTitle: null, ...over });
  const two = changes.findChanges([rec("q1", {}), rec("q2", { leaning: "b", answeredAt: "2026-12-01" })]);
  assert.deepEqual(two.map((c) => c.key), ["shift:plan:q1:q2", "repeat:plan:q2"]);
  // 答えの保存をやり直して答えた時刻が変わっても、鍵は変わらない（10/22 Codexの最後の確認②）
  const retried = changes.findChanges([rec("q1", {}), rec("q2", { leaning: "b", answeredAt: "2026-12-02" })]);
  assert.deepEqual(retried.map((c) => c.key), two.map((c) => c.key));
  const three = changes.findChanges([rec("q1", {}), rec("q2", { leaning: "b", answeredAt: "2026-12-01" }), rec("q3", { leaning: "b", answeredAt: "2027-01-01" })]);
  assert.deepEqual(three.map((c) => c.key), ["steady:plan:q2:q3", "repeat:plan:q3"]);
  const items = talk.changesWithReactions(two, new Map([["shift:plan:q1:q2", "yes"], ["repeat:plan:q2", "no"]]));
  assert.deepEqual(items, [{ key: "shift:plan:q1:q2", text: two[0].text, reaction: "yes" }]);
});

test("本人の名前：3つの旅のあとの呼び名の案はなくし、いちばん最初の設定で聞く名前を、REMORIがときどき呼ぶ（10/22 社長「一番最初の段階で名前を聞けばいいと思う」）", async () => {
  const fs = await import("node:fs");
  assert.equal(fs.existsSync(path.resolve(here, "./name.ts")), false, "呼び名の案の仕組みはない");
  const sql = await readFile(path.resolve(here, "../../../../supabase/migrations/012_kizuki.sql"), "utf8");
  assert.match(sql, /alter table owners add column if not exists self_name/);
  assert.doesNotMatch(sql, /remori_names/);
  assert.match(persona.TALK_PERSONA, /持ち主が教えてくれた名前/);
  const route = await readFile(path.resolve(here, "../../../app/api/owner/self-name/route.ts"), "utf8");
  assert.match(route, /length >= 1 && length <= 12/);
});

test("本人の答えを読めなかったら、変化の候補は材料に入れない（「違う」と答えたものが戻らない・10/22 Codexの最後の確認①）", async () => {
  MOCKS["../clients"].supabase.from = (table) => {
    const q = {
      select() { return q; },
      eq() { return table === "kizuki_reactions" ? Promise.resolve({ data: null, error: new Error("読めない") }) : q; },
      maybeSingle() { return Promise.resolve({ data: { note: { tendencies: [], changes: [] } }, error: null }); },
    };
    return q;
  };
  const carried = [
    { id: "q1", shape: "plan", sides: ["決めておく", "まかせる"], own_words: false, pair_order: "same", leaning: "a", answered_at: "2026-11-01", memories: null },
    { id: "q2", shape: "plan", sides: ["決めておく", "まかせる"], own_words: false, pair_order: "same", leaning: "b", answered_at: "2026-12-01", memories: null },
  ];
  const overview = await talk.loadOverview("owner", carried, []);
  assert.deepEqual(overview.found, []);
  MOCKS["../clients"].supabase.from = undefined;
});

test("名前：見た目の12文字に加えて、DBの40文字にも収める（絵文字の合成で長くなる名前は受け付けない・10/22 Codexの最後の確認③）", async () => {
  for (const file of ["../../../app/api/owner/self-name/route.ts", "../../../app/api/owner/name/route.ts"]) {
    const source = await readFile(path.resolve(here, file), "utf8");
    assert.match(source, /length <= 12 && \[\.\.\.s\]\.length <= 40/, file);
  }
});

test("/api/talk：同じ送信IDの発言は、送り直しても保存もAIの呼び出しもしない（通信が切れたあとの二重保存を防ぐ・10/22 Codexの通しの確認①）", async () => {
  const clientId = "22222222-2222-4222-8222-222222222222";
  const start = baseTalk({ phase: "metaphor", state: { invite: "x", turns: { metaphor: 1 }, total: 1, heard: [] }, messages: opening });
  const route = await talkRoute({ talk: start, replies: [[{ type: "text", text: "じゃあ、雨の日でも？" }]] });
  await route.post({ kind: "message", talkId: TALK_ID, text: "大事にする人だと思う", clientId });
  assert.deepEqual(route.db.talk.state.clientIds, [clientId]);
  const savedMessages = route.db.talk.messages.length;
  const again = await route.post({ kind: "message", talkId: TALK_ID, text: "大事にする人だと思う", clientId });
  assert.equal(again.json.duplicate, true);
  assert.equal(route.db.talk.messages.length, savedMessages, "2回目は保存しない");
  assert.equal(route.requests.length, 1, "AIは1回だけ");
  // 鍵を取ったあとに読み直したとき、ほかの送信が同じ発言を保存し終えていたら、そこで止める
  const late = await talkRoute({ talk: start, replies: [] });
  let reads = 0;
  late.db.loadHook = (t) => (++reads > 1 ? { ...t, updated_at: "u-saved", state: { ...t.state, clientIds: [clientId] } } : t);
  const res = await late.post({ kind: "message", talkId: TALK_ID, text: "大事にする人だと思う", clientId });
  assert.equal(res.json.duplicate, true);
  assert.equal(late.requests.length, 0);
});

test("/api/talk：別の端末の発言をはさんでも、前に保存した発言の送り直しは保存しない（10/22 Codexの通しの再確認）", async () => {
  const a = "33333333-3333-4333-8333-333333333333";
  const b = "44444444-4444-4444-8444-444444444444";
  const start = baseTalk({ phase: "metaphor", state: { invite: "x", turns: { metaphor: 1 }, total: 1, heard: [] }, messages: opening });
  const route = await talkRoute({ talk: start, replies: [[{ type: "text", text: "じゃあ、雨の日でも？" }], [{ type: "text", text: "そうなんだ。" }]] });
  await route.post({ kind: "message", talkId: TALK_ID, text: "大事にする人だと思う", clientId: a });
  await route.post({ kind: "message", talkId: TALK_ID, text: "雨でも使うかな", clientId: b });
  const saved = route.db.talk.messages.length;
  const resend = await route.post({ kind: "message", talkId: TALK_ID, text: "大事にする人だと思う", clientId: a });
  assert.equal(resend.json.duplicate, true);
  assert.equal(route.db.talk.messages.length, saved);
  assert.equal(route.requests.length, 2);
  assert.deepEqual(route.db.talk.state.clientIds, [a, b]);
});

// ---------- 「いまのきみ」（会話ではなく、結果だけ・10/23 社長） ----------

test("いまのきみ：たとえ（45字）・つまり（90字）・2つから選ぶ問いを確かめる。引用・重い言葉・評価・診断・本の中の言葉は使わない。根拠は2つ以上の旅（旅が1つなら1つ）", () => {
  const events = [
    event({ id: "a", title: "海", bookWords: ["黙ってても通じるのがいちばん楽"] }),
    event({ id: "b", title: "山" }),
    event({ id: "c", title: "冬", heavy: true }),
  ];
  const good = {
    metaphor: "きみは、いつも同じ席に座るお店の常連さんみたい。",
    meaning: "海のときも山のときも、いつものメンバーと決まった場所を選んでいるよ。安心できる場所を大事にしているのかも。",
    change: "前の海では人に任せていたけど、山では自分で場所を決めたのかも。",
    sides: ["いつもの場所", "まだ知らない場所"],
    question: "「いつもの場所」と「まだ知らない場所」、次の旅ではどっちを大事にしたい？",
    matches_pair: "same",
    trips: ["海", "山", "存在しない旅"],
  };
  const ok = insightRules.checkInsight(good, events);
  assert.equal(ok.ok, true, ok.reason);
  assert.deepEqual(ok.insight.trips, ["海", "山"]);
  assert.equal(ok.insight.pairOrder, "same");
  const bad = (over, re) => {
    const r = insightRules.checkInsight({ ...good, ...over }, events);
    assert.equal(r.ok, false, JSON.stringify(over));
    assert.match(r.reason, re);
  };
  bad({ metaphor: "あ".repeat(46) }, /45字/);
  bad({ meaning: "あ".repeat(91) }, /90字/);
  bad({ meaning: "「楽しい」と言っていたね。" }, /かぎかっこ/);
  bad({ meaning: "黙ってても通じるのがいちばん楽な相手を選ぶのかも。" }, /本の中/);
  bad({ metaphor: "きみは、別れを怖がる子みたい。" }, /重い/);
  bad({ question: "「いつもの場所」と「まだ知らない場所」、どっちを選ぶべき？" }, /評価/);
  bad({ metaphor: "きみは、慎重タイプみたい。" }, /診断|型/);
  bad({ question: "どっちが好き？" }, /そのまま/);
  bad({ trips: ["海", "冬"] }, /2つ以上/);
  // 前とくらべて：旅が2つ以上なら、旅の名前を入れて60字以内
  bad({ change: "" }, /前とくらべて/);
  bad({ change: "前とちがって、自分で決めるようになったのかも。" }, /前とくらべて/);
  bad({ change: "前の海では" + "あ".repeat(60) }, /前とくらべて/);
  bad({ change: "前の海では、べきだと思っていたのかも。" }, /評価/);
  // 旅が1つしかないときは、根拠も1つでよい。前とくらべては空にする。1回分なので「いつも」と言わない
  const single = { ...good, metaphor: "きみは、お気に入りの席を見つけたお客さんみたい。", meaning: "海では、決まったメンバーと決まった場所を選んでいたよ。安心できる場所を大事にしているのかも。", trips: ["海"] };
  const one = insightRules.checkInsight(single, [events[0]]);
  assert.equal(one.ok, true, one.reason);
  assert.equal(one.insight.change, "");
  assert.equal(insightRules.checkInsight({ ...single, meaning: "海でも、いつもの場所を選んだのかも。" }, [events[0]]).ok, false);
  // 旅が1つでも、旅の前の答えがあれば、それとくらべる1文が要る
  assert.match(insightRules.checkInsight(single, [events[0]], { baseline: true }).reason, /前とくらべて/);
  assert.match(insightRules.checkInsight({ ...single, change: "海では、自分で場所を決めたのかも。" }, [events[0]], { baseline: true }).reason, /はじめる前/);
  const withBefore = insightRules.checkInsight({ ...single, change: "はじめる前は段取り役を選んでいたけど、海では任せていたのかも。" }, [events[0]], { baseline: true });
  assert.equal(withBefore.ok, true, withBefore.reason);
  assert.equal(ok.insight.change, good.change);
});

test("いまのきみの材料：前に見せたものと本人の答えを渡す（「違う」はくり返さない・変化を見つける）。REMORIの決まり（会話しない・引用しない・料理のたとえなし）", () => {
  const text = insightRules.insightMaterial(["# 材料"], [
    { metaphor: "きみは、地図を持たない散歩みたい。", trips: ["海"], reaction: "no" },
    { metaphor: "きみは、同じ席の常連さんみたい。", trips: ["山"], reaction: "yes" },
  ]);
  assert.match(text, /前に見せた「いまのきみ」/);
  assert.match(text, /地図を持たない散歩/);
  assert.match(text, /本人「違う」（くり返さない）/, "否定は再提示防止の材料として渡す");
  assert.match(text, /同じ席の常連さん.*本人「合ってる」/);
  for (const rule of ["会話はしません", "答えは言わない", "かぎかっこの引用は使わない", "食べる・料理のたとえは使わない", "前の〇〇では〜だったけど"]) {
    assert.ok(insightRules.INSIGHT_RULES.includes(rule), rule);
  }
});

// ---------- 旅の前のきみ（0回目）・きみの糸（10/23 社長） ----------
const thread = await load("./thread.ts");

test("旅の前のきみ：記録の整理と同じ4つの物差しから選ぶ（分からない・なかったは選べない）。材料には、旅の記録とちがった所を出す", () => {
  const answers = { valued: "景色", role: "段取り役", unplanned: "立て直した", after: "名残おしい" };
  assert.equal(thread.BaselineAnswers.safeParse(answers).success, true);
  assert.equal(thread.BaselineAnswers.safeParse({ ...answers, role: "わからない" }).success, false);
  assert.equal(thread.BaselineAnswers.safeParse({ ...answers, unplanned: "なかった" }).success, false);
  assert.equal(thread.BaselineAnswers.safeParse({ ...answers, after: "うれしい" }).success, false);
  const lines = thread.baselineLines(answers, [event({ id: "a", title: "海", axes: { role: "任せる側", valued: "景色", unplanned: "わからない" } }), event({ id: "b", title: "冬", heavy: true, axes: { role: "見守り役" } })]).join(String.fromCharCode(10));
  assert.match(lines, /はじめる前のきみ/);
  assert.match(lines, /「海」では、思い出での役まわりが「段取り役」（はじめる前）→「任せる側」/);
  assert.doesNotMatch(lines, /大事にしたいものが「景色」（はじめる前）→/, "同じなら出さない");
  assert.doesNotMatch(lines, /冬/, "重い話の旅は比べない");
  assert.deepEqual(thread.baselineLines(null, []), []);
});

test("きみの糸：旅を古い順に、確かめた名前・大事にしていたもの・前とくらべての1文。重い話は名前と日付だけ・「違う」の1文は出さない", () => {
  const events = [
    event({ id: "b", title: "山", date: "2026-11-01", confirmedLabel: "朝日同好会", axes: { valued: "人" } }),
    event({ id: "a", title: "海", date: "2026-08-01", confirmedLabel: null, axes: { valued: "わからない" } }),
    event({ id: "c", title: "冬", date: "2026-12-01", heavy: true, confirmedLabel: "x", axes: { valued: "景色" } }),
  ];
  const insights = [{ aboutId: "b", change: "前の海では景色だったけど、山では人なのかも。", reaction: null }, { aboutId: "c", change: "重い", reaction: null }, { aboutId: "a", change: "旅の前は…", reaction: "no" }];
  const t = thread.buildThread(events, insights, { answers: { valued: "景色", role: "段取り役", unplanned: "立て直した", after: "名残おしい" }, at: "2026-07-01" });
  assert.deepEqual(t.trips.map((x) => x.title), ["海", "山", "冬"]);
  assert.deepEqual(t.trips[0], { id: "a", title: "海", date: "2026-08-01", heavy: false, label: null, valued: null, change: null });
  assert.equal(t.trips[1].label, "朝日同好会");
  assert.equal(t.trips[1].valued, "人");
  assert.equal(t.trips[1].change, "前の海では景色だったけど、山では人なのかも。");
  assert.deepEqual([t.trips[2].label, t.trips[2].valued, t.trips[2].change], [null, null, null]);
  assert.equal(t.before.role, "段取り役");
  assert.equal(thread.buildThread([], [], null).before, null);
});

test('いまのきみ：1・2・3旅で、一般論と断定だけの案を通さない', () => {
  const trips = ['鎌倉', '日光', '箱根'].map((title, i) => event({ id: String(i), title }));
  const draft = {
    metaphor: 'きみは、寄り道の地図を持つ旅人みたい。',
    meaning: '鎌倉では、海までの寄り道を大事にしていたのかも。', change: '',
    trips: ['鎌倉'], sides: ['寄り道の時間', '決めた行き先'],
    question: '寄り道の時間と決めた行き先、次の旅ではどっちを大事にしたい？', matches_pair: 'same',
  };
  for (const n of [1, 2, 3]) {
    const input = n === 1 ? draft : { ...draft, trips: ['鎌倉', '日光'], meaning: '鎌倉と日光では、寄り道の時間を大事にしていたのかも。', change: '鎌倉では任せていたけど、日光では自分で決めたのかも。' };
    assert.equal(insightRules.checkInsight(input, trips.slice(0, n)).ok, true);
    assert.equal(insightRules.checkInsight({ ...input, meaning: '自分の時間を大切にしているのかも。' }, trips.slice(0, n)).ok, false, '根拠の配列だけでは、誰にでも言える文を通さない');
    assert.equal(insightRules.checkInsight({ ...input, meaning: input.meaning.replace('のかも。', '。') }, trips.slice(0, n)).ok, false, '断定で結ばない');
    if (n > 1) {
      assert.equal(insightRules.checkInsight({ ...input, change: '日光では自分で決めたのかも。' }, trips.slice(0, n)).ok, false, '片方の旅だけで比較しない');
      assert.equal(insightRules.checkInsight({ ...input, change: input.change.replace('のかも。', '。') }, trips.slice(0, n)).ok, false);
    }
  }
});

test('きみの糸：最新の候補を否定したら、古い候補を復活させない', async () => {
  const thread = await load('./thread.ts');
  const insights = [
    { aboutId: 'a', change: '前の候補なのかも。', reaction: 'yes' },
    { aboutId: 'a', change: '新しい候補なのかも。', reaction: 'no' },
  ];
  assert.equal(thread.buildThread([event({ id: 'a' })], insights, null).trips[0].change, null);
});

test('同じ名前の旅が2回あっても、存在しない別名を要求しない', () => {
  const events = [event({id:'first',title:'鎌倉'}),event({id:'second',title:'鎌倉'})];
  const raw = {metaphor:'きみは、歩幅を変えてみる旅人みたい。',meaning:'前の鎌倉でも今回の鎌倉でも、寄り道を大事にしていたのかも。',change:'前の鎌倉では任せていたけど、今回の鎌倉では自分で決めたのかも。',trips:['鎌倉'],sides:['寄り道の時間','決めた行き先'],question:'寄り道の時間と決めた行き先、次の旅ではどっちを大事にしたい？',matches_pair:'same'};
  const checked = insightRules.checkInsight(raw,events);
  assert.equal(checked.ok,true,checked.reason);
  assert.deepEqual(checked.insight.trips,['鎌倉']);
});
