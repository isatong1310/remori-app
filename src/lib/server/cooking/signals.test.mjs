import test from "node:test";
import assert from "node:assert/strict";
import { answerStyle, axisChanges, freshWeightedPick, keepPeakWithin, peakLast, styleGuide, verbatimQuote } from "./signals.ts";

test("答え方：直近6つの中央値で、一度の長文に振り回されず話し方の変化には合わせる", () => {
  assert.equal(answerStyle(["楽しかった"]), null, "答えが1つでは決めない");
  assert.equal(answerStyle(["楽しかった", "海", "うん、よかった"]).style, "short");
  assert.equal(answerStyle(["川で釣りをしようとしたけど、雨で増水していてできなかった", "友だちが焚き火をずっと見ていた"]).style, "medium");
  const long = "朝早く起きて、まだ誰もいない川原で、友だちと二人でコーヒーをいれて飲んだ時間がいちばん残っていて、高校のときの部活の朝練を思い出して、なんだか少しだけ泣きそうになった";
  assert.equal(answerStyle([long, long, "うん"]).style, "long");
  assert.equal(answerStyle(["海", "空", "山", "川", "うん", "楽しい", long]).style, "short", '一度の長文だけで聞き方を変えない');
  assert.equal(answerStyle(["海", "空", "山", "川", "うん", "楽しい", long, long, long, long]).style, "long", '話し始めてから長く話すようになったら、最初の短答に固定しない');
  assert.equal(answerStyle([long, long, long, long, '海', '空', 'うん', 'そう']).style, 'short', '短い返事に変わった場合も問いの負担を合わせる');
});

test("答えの長さで負担を変え、長く話す人にも質問を増やさない", () => {
  assert.match(styleGuide(["楽しかった", "海"]), /一枚か一つの動きだけ/);
  assert.match(styleGuide(["楽しかった", "海"]), /詰まったときだけ.*本人がすでに話した二つ.*一度だけ/);
  assert.match(styleGuide(["楽しかった", "海"]), /話す意欲や性格は字数では分からない/);
  assert.match(styleGuide(["a".repeat(90), "b".repeat(80)]), /長さを理由に深い問いへ進めず/);
  assert.equal(styleGuide(["川で釣りをしようとしたけど、雨でできなかった", "友だちが焚き火をずっと見ていた"]), null);
  assert.equal(styleGuide(["楽しかった"]), null);
});

test("物差し：わからないは比べず、ちがった所と温度の大きな差だけを変化にする", () => {
  const prev = { axes: { role: "段取り役", valued: "人", unplanned: "わからない", after: "名残おしい" }, temperature: 2 };
  const cur = { axes: { role: "任せる側", valued: "人", unplanned: "楽しんだ", after: "わからない" }, temperature: 4 };
  assert.deepEqual(
    axisChanges(prev, cur).map((c) => [c.key, c.from, c.to]),
    [["role", "段取り役", "任せる側"], ["temperature", "2/5", "4/5"]],
  );
  assert.deepEqual(axisChanges(prev, { ...cur, temperature: 3 }).map((c) => c.key), ["role"], "温度の差が1なら変化にしない");
  assert.deepEqual(axisChanges(null, cur), []);
  assert.deepEqual(axisChanges({ temperature: 3 }, { temperature: 3 }), [], "物差しのない古いカードでも落ちない");
});

test("選び方：直近2回で使ったものを避け、残りの中では重いものを選びやすい", () => {
  const items = [{ key: "a", weight: 1 }, { key: "b", weight: 3 }, { key: "c", weight: 1 }];
  assert.equal(freshWeightedPick(items, [new Set(["a", "b"]), new Set(["a"])], () => 0.5).key, "c");
  assert.equal(freshWeightedPick(items, [new Set(["a", "b", "c"]), new Set(["c"])], () => 0.99).key, "b", "全部使っていたら直前の1回だけ避ける");
  // 重み1:3:1 → 0〜0.2が a、0.2〜0.8 が b、0.8〜 が c
  assert.equal(freshWeightedPick(items, [new Set()], () => 0.1).key, "a");
  assert.equal(freshWeightedPick(items, [new Set()], () => 0.5).key, "b");
  assert.equal(freshWeightedPick(items, [new Set()], () => 0.9).key, "c");
});

test("山場：写真の最後へ動かし、上限で切るときも残す", () => {
  const scenes = ["m1", "m2", "m3", "m4"].map((id) => ({ media_id: id }));
  assert.deepEqual(peakLast(scenes, "m2").map((s) => s.media_id), ["m1", "m3", "m4", "m2"]);
  assert.deepEqual(peakLast(scenes, null), scenes);
  assert.deepEqual(peakLast(scenes, "nothing"), scenes);
  const ten = Array.from({ length: 10 }, (_, i) => ({ id: i, peak: i === 9 }));
  assert.deepEqual(keepPeakWithin(ten, 8, (s) => s.peak).map((s) => s.id), [0, 1, 2, 3, 4, 5, 6, 9]);
});

test("本人の言葉：本人が言った一文だけを使い、言いかえは一番近い本人の一文に戻す", () => {
  const said = ["正直、もう一回高校に戻りたいって思った。部活の朝練みたいで。", "いまは大学で気をつかってばかりかも"];
  assert.equal(verbatimQuote("もう一回高校に戻りたいって思った", said), "正直、もう一回高校に戻りたいって思った。");
  assert.equal(verbatimQuote("「もう一回、高校に戻りたい」って思った。", said), "正直、もう一回高校に戻りたいって思った。", "表示するのは本人の句読点を含む一文");
  assert.equal(verbatimQuote("もう一度高校時代に戻りたいと感じた", said), "正直、もう一回高校に戻りたいって思った。", "言いかえは本人の一文に戻す");
  assert.equal(verbatimQuote("海外旅行がしたい", said), null, "近い一文がなければ使わない");
});

test("本人に見せない行：英語の注意書きの行だけを消し、日本語の文は流れのまま渡す", async () => {
  const { isMetaLine, stripMetaLines, createLineFilter } = await import("./signals.ts");
  assert.equal(isMetaLine("Wait, photo tag must be at start. Let me fix: just start with tag."), true);
  assert.equal(isMetaLine("Hmm, again tag placement. Better to start with it next time."), true);
  assert.equal(isMetaLine("OK、じゃあ次の写真を見てみよう"), false);
  assert.equal(isMetaLine("Ask why."), true, "日本語のない短い英字の行も注意書き（10/18 通し確認）");
  assert.equal(isMetaLine("[[photo:8]] Ask why."), true);
  assert.equal(isMetaLine("[[photo:3]]この散歩、きみが押してたんだね。"), false);
  const text = "ゆっくり歩いた時間、結んでおくね。[[photo:6]]空港のこと聞かせて？\n\nWait, photo tag must be at start. Let me fix.\n本人の言葉、覚えておくね。";
  assert.equal(stripMetaLines(text), "ゆっくり歩いた時間、結んでおくね。[[photo:6]]空港のこと聞かせて？\n\n本人の言葉、覚えておくね。");
  let shown = "";
  const filter = createLineFilter((t) => (shown += t));
  for (const piece of ["ゆっくり歩", "いた時間。\nWa", "it, photo tag must be ", "at start.\nOK、", "次の写真へ"]) filter.push(piece);
  assert.equal(shown, "ゆっくり歩いた時間。", "日本語の行は届いた分からすぐ出す。英字で始まる行は止める");
  filter.flush();
  assert.equal(shown, "ゆっくり歩いた時間。\nOK、次の写真へ");
});


test("引用：否定・長音を落とさず、長すぎる発言や無関係な文を採用しない", () => {
  assert.equal(verbatimQuote("楽しかった", ["楽しかったわけじゃない。"]), "楽しかったわけじゃない。");
  assert.equal(verbatimQuote("アトがよかった", ["アートがよかった。"]), "アートがよかった。");
  assert.equal(verbatimQuote("海", ["海"]), null);
  assert.equal(verbatimQuote("楽しかった", ["「楽しかった！？」"]), "「楽しかった！？」");
  assert.equal(verbatimQuote("空がきれい", ["空がきれい" + "あ".repeat(130)]), null);
});

test("古い物差し・未知・範囲外の温度は変化の根拠にしない", () => {
  assert.deepEqual(axisChanges({ axes: { role: "旧形式" }, temperature: 0 }, { axes: { role: "段取り役" }, temperature: 5 }), []);
  assert.deepEqual(axisChanges({ temperature: null }, { temperature: 4 }), []);
  assert.deepEqual(axisChanges({ temperature: 1.5 }, { temperature: 5 }), []);
  assert.equal(answerStyle(["スキップ", "わからない", "海がきれいだった"]), null);
});

test("表示と保存：記号・写真タグ・未完成タグ・空行を、どのチャンク境界でも同じように扱う", async () => {
  const { createLineFilter, stripMetaLines } = await import("./signals.ts");
  const cases = [
    ["- Wait, this is an internal note.\n次へ。", "次へ。"],
    ["[[photo:12]] Wait, this is an internal note.\n次へ。", "次へ。"],
    ["  [[photo:12]]あのとき。\n\n\n\n次へ。  ", "[[photo:12]]あのとき。\n\n次へ。"],
    ["聞かせてね。[[photo", "聞かせてね。"],
    ["聞かせてね。[[photo:12]", "聞かせてね。"],
    ["聞かせてね。[[pho\n次へ。", "聞かせてね。\n次へ。"],
    ["OK、次の写真へ。\r\n海だね。", "OK、次の写真へ。\n海だね。"],
    ["[[photo:2]]海だね。[[photo:3]]空だね。", "[[photo:2]]海だね。[[photo:3]]空だね。"],
  ];
  for (const [source, expected] of cases) {
    assert.equal(stripMetaLines(source), expected);
    for (let cut = 0; cut <= source.length; cut++) {
      let shown = "";
      const filter = createLineFilter((part) => { shown += part; });
      filter.push(source.slice(0, cut)); filter.push(source.slice(cut)); filter.flush();
      assert.equal(shown, expected, `境界${cut}: ${source}`);
    }
  }
});
