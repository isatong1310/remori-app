// 気づきと変化の仕組み（REMORIの底の「たとえ話」）の材料選び。設計は docs/inner-design/kizuki.md。
// 社長が送った2つのたとえ話（壊れかけた傘／相手によって変わる性格・2026-10-22）から取り出した、共通の考え：
//   人は、持ち続けているもの（物・人・ふるまい）に、2つの思いを重ねている。
//   その2つを本人の言葉で分けて、どちらを大事にしたいかを、本人が自分で選べるようにする。
// ここでは「どの形（重なりやすい2つ）で話すか」と「REMORIに渡す材料」を、覚えている出来事から決まった計算で選ぶ。AIは使わない。
// 出来事は、いまは旅だけ。ほかの出来事（音楽・走った日…）が増えても同じ形で選べるよう、旅だけの言葉に頼らない
// （遍歴サイトの将来像「ぼくは、旅だけのお守りじゃない。人生のどんな出来事にも、ぼくはいる」）。
// DBにもAIにもふれないので server-only を付けない（テストから直接読む）。

import { freshWeightedPick, UNKNOWN, type Axes } from "../cooking/signals";
import { fitLines, MEMORY_LIMITS, shortText } from "../cooking/memory-layers";

export type EventKind = "trip";

// REMORIが覚えている出来事1つ（いまは、結んだ旅1つ）。本人の言葉そのもの（本の中で話したこと）は持たせない。
export type KizukiEvent = {
  id: string;
  kind: EventKind;
  title: string;
  date: string | null; // 出来事の始まった日
  boundAt: string; // 結んだ時刻（動画の構成ができた時刻）
  together: "solo" | "with" | null; // ひとりか、誰かとか
  axes: Partial<Axes> | null; // 記録の整理（本人に未確認）
  keepReason: string; // 残したい理由（本人の話の要約。引用ではない）
  confirmedSelf: string | null; // 本人が「合ってる」と答えた姿か、本人の言い直しの要約
  confirmedLabel?: string | null; // 本人が「合ってる」と答えた名前だけ（きみの糸に出す）
  confirmedInsight?: { kind: "confirmed" | "correction" | "label"; text: string; supplement?: string } | null; // いまのきみの生成専用。画面やたとえ話には引用しない
  gap?: string; // 行く前に思っていたことと実際のちがい（要約。引用ではない）
  happening: string; // 予定外のことと、そのときの本人（要約）
  moment?: string; // 本人が選んだ場面の要約。写真の被写体と撮影中の行動を区別する
  summary?: string; // 場面欄が空のカードでも、旅の要約を根拠にできる
  heavy: boolean; // 重い話が出た出来事。中身を材料にしない
  // 本の中で話した言葉（本人の引用・言い直し）。材料には入れず、記憶ノートの文章にまぎれていないかを確かめるためだけに使う
  bookWords: string[];
  cardReady?: boolean; // 記録カードの作成前に「いまのきみ」の1回を使わないためのしるし
  correction?: string; // 本の言い直し。生成の訂正材料にだけ使い、画面には引用しない
};

// 重い話のしるし。cooking/visuals.ts の HEAVY と同じ言葉に、命・お金の苦しさ・家族や恋人とのもめごと・心や体の不調の言葉を足した（10/22 Codexの見直し②）。
// 出たら、その出来事の中身はたとえ話の材料にしない。問いに入っていたら、次の旅へ持ち越さない（多めに止めてよい）
export const HEAVY = /つら|辛かった|悲し|泣い|泣き|怖かった|不安|しんど|最悪|ケンカ|喧嘩|別れ|病気|病院|入院|亡くな|葬式|最後かもしれない|ごめん|死|自殺|消えたい|借金|離婚|別居|浮気|不倫|失恋|いじめ|虐待|暴力|DV|ハラスメント|パワハラ|セクハラ|うつ|鬱|自傷|リストカット|介護|障害|不登校|ひきこも|引きこも|妊娠|流産|解雇|クビ/u;

// 旅行中の短い謝り方だけは重い話と分ける。他の重い言葉があれば引き続き止める。
export const heavyStory = (text: string) => HEAVY.test(text.replace(/(?:待たせて|遅れて|遅くなって)ごめん(?:ね|なさい)?/gu, ""));

export type Shape = {
  key: string;
  name: string; // REMORIだけが読む名前
  pair: [string, string]; // 重なりやすい2つ（REMORIだけが読む。本人には、本人が会話で言った言葉で返す）
  seeds: string[]; // たとえの種の例（そのまま使わず、毎回新しく作る。1つの例をテンプレにしない・社長 10/18）
  bridge: string; // じぶんへ重ねる先のヒント
  // この形で話す手がかりの強さ。手がかりがなければ0（keep と show は、いつでも選べる弱い手がかりを持つ）
  weight: (events: KizukiEvent[]) => number;
};

const known = (v: string | undefined | null) => !!v && v !== UNKNOWN && v !== "なかった";
const light = (events: KizukiEvent[]) => events.filter((e) => !e.heavy);

export const SHAPES: Shape[] = [
  {
    key: "keep",
    name: "持ち続けるもの",
    pair: ["それ自体", "それに重ねている思い出や、これから"],
    seeds: ["ほつれても持ち歩くお守り（ぼく自身でもいい）", "底がすり減っても、いつもはくスニーカー", "もう雨を防げないけど、捨てられない傘", "何年も前のチケットの半券"],
    bridge: "残したい理由に出てきたもの・何度も選んでいるもの",
    weight: (events) => 0.5 + light(events).filter((e) => e.keepReason).length + light(events).filter((e) => e.axes?.after === "名残おしい").length * 0.5,
  },
  {
    key: "faces",
    name: "相手によって変わる自分",
    pair: ["相手に合わせる自分", "そのままの自分"],
    seeds: ["持ち主によって性格が変わるお守り（ぼく）", "お客さんによって話し方を変える美容師さん", "電話に出ると声が変わる人"],
    bridge: "誰といたかで、役まわりが変わったところ",
    weight: (events) => {
      const roles = new Set(light(events).map((e) => e.axes?.role).filter(known));
      const company = new Set(light(events).map((e) => e.together).filter(Boolean));
      return roles.size >= 2 ? 3 : roles.size === 1 && company.size >= 2 ? 1.5 : 0;
    },
  },
  {
    key: "plan",
    name: "決めておく／まかせる",
    pair: ["決めておきたい気持ち", "その場にまかせたい気持ち"],
    seeds: ["地図を見ないで、知らない町を歩く人", "1週間ぶんの服を、日曜に全部決めておく人", "くじ引きで行き先を決める人"],
    bridge: "予定どおりにいかなかったとき",
    weight: (events) => {
      const l = light(events);
      return l.filter((e) => known(e.axes?.unplanned)).length * 1.5 + l.filter((e) => e.happening).length * 0.5;
    },
  },
  {
    key: "return",
    name: "戻りたい／進みたい",
    pair: ["前の楽しかった時間", "これからの時間"],
    seeds: ["同じ映画を何回も観る人", "アルバムの好きな1曲だけをくり返す人", "いつも同じ店の同じ席に座る人"],
    bridge: "出来事のあとの気持ち（名残おしい・次へ向かいたい）",
    weight: (events) => {
      const after = light(events).map((e) => e.axes?.after).filter(known);
      const kinds = new Set(after);
      return kinds.has("名残おしい") && kinds.size >= 2 ? 3 : after.length ? 1 : 0;
    },
  },
  {
    key: "together",
    name: "誰かと／ひとりで",
    pair: ["誰かといる時間", "ひとりの時間"],
    seeds: ["観覧車にひとりで乗る人", "イヤホンを片耳だけ外して歩く人", "みんなで囲む焚き火と、ひとりで見る星"],
    bridge: "誰といたか・大事にしたもの",
    weight: (events) => {
      const l = light(events);
      const company = new Set(l.map((e) => e.together).filter(Boolean));
      const valued = new Set(l.map((e) => e.axes?.valued).filter(known));
      return (company.size >= 2 ? 2 : 0) + (valued.has("人") ? 1 : 0) + (valued.has("ひとりの時間") ? 1 : 0);
    },
  },
  {
    key: "show",
    name: "見せたい／しまっておきたい",
    pair: ["誰かに見せたい気持ち", "自分だけでしまっておきたい気持ち"],
    seeds: ["宝物を誰にも見せない子", "撮った写真をすぐ送る人と、送らない人", "鍵のかかる日記"],
    bridge: "誰かに話したいこと・自分だけの場面",
    weight: () => 0.5,
  },
];

export const shapeOf = (key: string) => SHAPES.find((s) => s.key === key) ?? SHAPES[0];

// 前の2回のたとえ話で使った形は避け、手がかりの強い形を選びやすくする（cooking/signals.ts の freshWeightedPick と同じ選び方）。
export function chooseShape(events: KizukiEvent[], recentShapes: string[], random: () => number = Math.random): Shape {
  const items = SHAPES.map((s) => ({ ...s, weight: s.weight(events) })).filter((s) => s.weight > 0);
  const avoid = [new Set(recentShapes.slice(0, 2)), new Set(recentShapes.slice(0, 1))];
  return shapeOf(freshWeightedPick(items, avoid, random).key);
}

export type Leaning = "a" | "b" | "both" | "neither" | "unclear";

// 前に持っていった問いと、次の出来事での答え（どちら寄りか）。答えの中身（本の中で話した言葉）は持たせない。
export type PreviousQuestion = { question: string; sides: [string, string]; leaning: Leaning | null; answeredIn: string | null };

export type Seed = {
  memoryVersion?: 2;
  shape: string;
  aboutId: string; // 話のきっかけの出来事（結んでから7日以上たった、まだたとえ話をしていない、いちばん新しい出来事）
  material: string[]; // REMORIに渡す材料の行
  previous: PreviousQuestion | null;
  avoid: string[]; // 前のたとえ話で使ったたとえ（同じものを使わない）
};

const AXIS_WORDS: Record<keyof Axes, string> = { role: "役まわり", valued: "大事にしたもの", unplanned: "予定外のときの動き", after: "そのあとの気持ち" };

// 出来事1つぶんの材料の行。重い話の出来事は、名前と日付だけにする（中身を持ち出さない）。
export function eventLines(event: KizukiEvent): string[] {
  const head = `「${event.title}」（${event.date ?? "日付なし"}・${event.together === "solo" ? "ひとり" : event.together === "with" ? "誰かと" : "誰といたか不明"}）`;
  if (event.heavy) return [`${head}：重い話が出た出来事。中身にはふれない`];
  const lines = [head];
  if (event.confirmedSelf) lines.push(`  - 本人が確かめた姿：${event.confirmedSelf}`);
  if (event.keepReason) lines.push(`  - 残したい理由（本人の話の要約。引用ではない）：${event.keepReason}`);
  const axes = (Object.keys(AXIS_WORDS) as (keyof Axes)[])
    .filter((k) => known(event.axes?.[k]))
    .map((k) => `${AXIS_WORDS[k]}「${event.axes?.[k]}」`);
  if (axes.length) lines.push(`  - 記録の整理（本人に未確認。使うときは「〜だったように覚えてるけど、合ってる？」と確かめる）：${axes.join("／")}`);
  if (event.happening) lines.push(`  - 予定外のこと（要約）：${event.happening}`);
  if (event.gap) lines.push(`  - その前に思っていたことと、実際のちがい（要約。そのときと、あとで話したときの変わり方の手がかり）：${event.gap}`);
  return lines;
}

const leaningWords = (q: PreviousQuestion) =>
  q.leaning === "a" ? `「${q.sides[0]}」寄り` : q.leaning === "b" ? `「${q.sides[1]}」寄り` : q.leaning === "both" ? "どっちも" : q.leaning === "neither" ? "どっちでもない" : null;

// REMORIの底で見る「これまでの出来事をまとめて見て、気づいていること」（仮説・本人に未確認）。
// tendencies・noteChanges：記憶ノート（本人が確かめたことだけを材料にAIが作った、くり返し出ていること・変わってきたこと）
// found：持っていった問いの答えから、決まった計算で見つけた変化の候補（changes.ts）
export type Overview = { tendencies: { text: string; trips: string[] }[]; noteChanges: string[]; found: string[]; memory?: string };


const QUOTE_MARK = /[「」『』“”"]/u;
const squash = (text: string) => text.replace(/[\s、。,.!?！？…・〜~]/g, "");

// 記憶ノート（AIが作った文章）を、REMORIの底の材料に使ってよい形だけにする。
// 外すもの：かぎかっこ（本人の言葉の引用のしるし）をふくむ・本の中の本人の言葉（6字以上の切れはし）をふくむ・重い言葉をふくむ・重い話の出来事を根拠にしている
// （文章を作り直すより、外すほうが確か。外しすぎてもREMORIは出来事の材料で話せる）
// 文章に、本の中の本人の言葉（6字以上の切れはし）がまぎれていないか
export function containsBookWords(text: string, events: KizukiEvent[]): boolean {
  return bookOverlap(text, events) !== null;
}
// いまのきみ（1030_11）：本人が確かめた気づきを土台に書くので、「予定を忘れて」「時間が増えた」のような6字の言い回しまで落とすと、
// 8案中6案が引用あつかいで落ちた。いまのきみもREMORIにさわったときだけ開く（社長 10/29）ので、文として写した10字以上の重なりだけを引用とみなす。
export const INSIGHT_QUOTE_SPAN = 10;
// 作り直しへ返すのは、AI自身が書いた文に重なる短い箇所だけ。本の原文全体は材料に渡さない。
// span：何文字つづけて重なったら引用とみなすか。たとえ話は6字。いまのきみは10字（下の INSIGHT_QUOTE_SPAN）
export function bookOverlap(text: string, events: KizukiEvent[], span = 6): string | null {
  const t = squash(text);
  for (const w of events.flatMap((e) => e.bookWords).map(squash).filter((w) => [...w].length >= span)) {
    const chars = [...w];
    for (let i = 0; i + span <= chars.length; i++) {const part=chars.slice(i,i+span).join("");if(t.includes(part))return part;}
  }
  return null;
}

export function safeOverview(raw: Overview, events: KizukiEvent[]): Overview {
  const heavyTitles = new Set(events.filter((e) => e.heavy).map((e) => e.title));
  const ok = (text: string) => !QUOTE_MARK.test(text) && !HEAVY.test(text) && !containsBookWords(text, events);
  return {
    tendencies: raw.tendencies.filter((t) => ok(t.text) && !t.trips.some((n) => heavyTitles.has(n))),
    // 「変わってきたこと」は、どの旅から来たかが書かれていない。重い話の旅がひとつでもあれば、まぎれを防ぐため使わない（10/22 Codexの3回目の見直し②）
    noteChanges: heavyTitles.size ? [] : raw.noteChanges.filter(ok),
    found: raw.found,
  };
}

// REMORIに渡す、このたとえ話の材料。始めるときに1回だけ作って seed.material に残す（会話の途中で変わらない・キャッシュが効く・REMORIが何を知っていたかが残る）。
// 「話す」は1つの出来事を振り返り、「たとえ話・いまのきみ」はこれまでをまとめて見る。どちらもREMORIの底にさわって開く（社長 10/29）。
// 全体像は上限つきの記憶ノートと1冊のまとめから。昔のカードを一斉に並べない（1029_05）。
export function materialLines(seed: Omit<Seed, "material">, events: KizukiEvent[], overview: Overview = { tendencies: [], noteChanges: [], found: [] }): string[] {
  const shape = shapeOf(seed.shape);
  const about = events.find((e) => e.id === seed.aboutId);
  // 本人が話題にした旅（さそいへの同意）1件だけ。全体像は記憶ノートと1冊のまとめから。
  const all = about ? [about] : [];
  const lines = [
    "# このたとえ話の材料（決まった計算で選んだもの。本人には見えない）",
    `- 形：${shape.name}（重なりやすい2つ：「${shape.pair[0]}」と「${shape.pair[1]}」。この言葉は本人に言わない。本人が会話で言った言葉で返す）`,
    `- たとえの種（そのまま使わず、これを参考に新しく作る）：${shape.seeds.join("／")}`,
    `- じぶんへ重ねる先：${shape.bridge}`,
    `- 話のきっかけ：${about ? `「${shortText(about.title, 60)}」を結んでから時間がたった` : "これまでの出来事"}。覚えている範囲だけから話す`,
  ];
  if (overview.memory) lines.push(overview.memory);
  const found = [
    ...(overview.memory ? [] : overview.tendencies).filter((t) => t.trips.length >= 2).slice(0, 6).map((t) => `くり返し出ていること（記憶ノート）：${shortText(t.text, 180)}（${t.trips.slice(0, 2).map((n) => `「${shortText(n, 60)}」`).join("・")}）`),
    ...overview.found.slice(0, overview.memory ? 0 : 2).map((c) => `持っていった問いの答えから：${shortText(c, 180)}`),
  ];
  if (found.length) {
    lines.push("- これまでの出来事をまとめて見て、ぼくが気づいていること（どれも仮説で、本人に未確認。使うときは「〜なのかもって思ってるんだけど、どう？」と確かめる）：", ...found.map((f) => `  - ${f}`));
  }
  lines.push("- 話題にしている思い出：", ...fitLines(all.flatMap(eventLines), MEMORY_LIMITS.card));
  if (seed.previous) {
    const lean = leaningWords(seed.previous);
    lines.push(
      `- 前に持っていった問い：「${seed.previous.question}」`,
      seed.previous.answeredIn
        ? `  - 「${seed.previous.answeredIn}」の振り返りで、本人が答えた${lean ? `（${lean}だったと記録されている。本人に未確認）` : ""}。答えの中身は言わない`
        : "  - まだ次の振り返りで聞いていない。ここでは答えを求めない",
    );
  }
  if (seed.avoid.length) lines.push(`- 前のたとえ話で使ったたとえ（同じもの・似たものは使わない）：${seed.avoid.join("／")}`);
  return lines;
}

// 旧版の全旅を含むseedはAIへ戻さない。会話のログ自体はそのまま残す。
export const seedText = (seed: Seed, currentMemory?: string) => seed.memoryVersion === 2
  ? fitLines(currentMemory === undefined ? seed.material : [currentMemory, ...seed.material.filter(line => !line.startsWith("記憶ノート："))], 7000).join("\n") : "";
