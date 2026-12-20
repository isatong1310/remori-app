// 内部設計のしるし（docs/inner-design.md）。AIを呼ばず、決まった計算で出すものだけを置く。
// 1. 答え方：本人の答えの長さから、聞き方を変える合図を出す（短い人には選んで答えられる問い、長い人には早めに1段深く）
// 2. 変化の物差し：旅どうしを同じ5つの物差しで比べ、ちがった所を「変化の候補」にする
// 3. 山場：動画で、いちばん気持ちが動いた場面を写真の最後に置く。本人の言葉は、本人が本当に言った一文だけを使う
// DBにもAIにもふれない純粋な関数なので、server-only を付けない（テストから直接読む）。

// ---------- 1. 答え方 ----------

export type AnswerStyle = "short" | "medium" | "long";

const SHORT_MAX = 18; // 中央値がこれ以下なら「短め」（「楽しかった」「海がきれいだった」くらい）
const LONG_MIN = 70; // 中央値がこれ以上なら「たくさん話す」

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

// 直近6つの答えの長さの中央値を使う。話し方が変わっても、最初の短答だけで聞き方を固定しない。
export function answerStyle(utterances: string[]): { style: AnswerStyle; typical: number } | null {
  const lengths = utterances
    .map((u) => u.trim())
    .filter((u) => u && !/^(?:スキップ|わからない|パス)[。！!]?$/u.test(u))
    .slice(-6)
    .map((u) => [...u].length);
  if (lengths.length < 2) return null;
  const typical = Math.round(median(lengths));
  return { style: typical <= SHORT_MAX ? "short" : typical >= LONG_MIN ? "long" : "medium", typical };
}

// 会話の途中でREMORIに渡す「答え方のめやす」（運営からの合図。本人には見せない）。ふつうの長さなら何も足さない。
export function styleGuide(utterances: string[]): string | null {
  const found = answerStyle(utterances);
  if (!found || found.style === "medium") return null;
  if (found.style === "short") {
    return `答え方のめやす：最近の返事は短め（だいたい${found.typical}字）。話す意欲や性格は字数では分からない。一枚か一つの動きだけを聞き、短くても話が進んでいるならそのままついて行く。本人が詰まったときだけ、写真で指せるものか本人がすでに話した二つから、一度だけ少し手伝う。短い答えを責めない・急かさない。`;
  }
  return `答え方のめやす：最近は長く話している（だいたい${found.typical}字）。本人がいま話したい具体的な動きか言葉を1つだけ拾う。理由まで話していたら聞き直さない。長さを理由に深い問いへ進めず、毎回の要約やオウム返しは要らない。`;
}

// ---------- 2. 変化の物差し ----------

export const UNKNOWN = "わからない";

export const AXES = {
  role: { label: "自分の役まわり", options: ["段取り役", "任せる側", "盛り上げ役", "見守り役", "ひとりで決めた", UNKNOWN] },
  valued: { label: "大事にしたもの", options: ["人", "景色", "食べもの", "ひとりの時間", "挑戦", "のんびり", UNKNOWN] },
  unplanned: { label: "予定どおりにいかないときの動き", options: ["楽しんだ", "立て直した", "人に任せた", "がまんした", "なかった", UNKNOWN] },
  after: { label: "終わったあとの気持ち", options: ["名残おしい", "すっきり", "早く日常に戻りたかった", "次へ向かいたい", UNKNOWN] },
} as const;

export type AxisKey = keyof typeof AXES;
export type Axes = { [K in AxisKey]: (typeof AXES)[K]["options"][number] };
export const AXIS_KEYS = Object.keys(AXES) as AxisKey[];

export type AxisChange = { key: AxisKey | "temperature"; label: string; from: string; to: string };

// 前の旅と今回の旅で、物差しの値がちがった所。どちらかが「わからない」の物差しは比べない。
// 気持ちの温度（1〜5）は、2以上ちがったときだけ変化とみなす。
export function axisChanges(
  prev: { axes?: Axes | null; temperature?: number | null } | null,
  cur: { axes?: Axes | null; temperature?: number | null } | null,
): AxisChange[] {
  if (!prev || !cur) return [];
  const changes: AxisChange[] = [];
  for (const key of AXIS_KEYS) {
    const from = prev.axes?.[key];
    const to = cur.axes?.[key];
    const options: readonly string[] = AXES[key].options;
    if (!from || !to || !options.includes(from) || !options.includes(to) || from === UNKNOWN || to === UNKNOWN || from === to) continue;
    changes.push({ key, label: AXES[key].label, from, to });
  }
  const t1 = prev.temperature;
  const t2 = cur.temperature;
  if (validTemperature(t1) && validTemperature(t2) && Math.abs(t1 - t2) >= 2) {
    changes.push({ key: "temperature", label: "気持ちの温度", from: `${t1}/5`, to: `${t2}/5` });
  }
  return changes;
}

export const validTemperature = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;

export const axisChangeText = (c: AxisChange) => `${c.label}：前は「${c.from}」→ 今回は「${c.to}」`;

// ---------- 選び方（前の2回と重ならないように、効きそうなものを選びやすく） ----------

export type Weighted = { key: string; weight?: number };

function weightedPick<T extends Weighted>(items: T[], random: () => number): T {
  const total = items.reduce((sum, item) => sum + (item.weight ?? 1), 0);
  let r = random() * total;
  for (const item of items) {
    r -= item.weight ?? 1;
    if (r < 0) return item;
  }
  return items[items.length - 1];
}

// 避けるものを段階的にゆるめる：直近2回で使ったものを避ける → 無理なら直前の1回だけ避ける → それも無理なら避けずに選ぶ。
// 残った候補の中では、重みの大きいもの（はっとしやすいもの・本人に効いたもの）を選びやすくする。
export function freshWeightedPick<T extends Weighted>(items: T[], avoidLayers: Set<string>[], random: () => number = Math.random): T {
  for (const avoid of avoidLayers) {
    const fresh = items.filter((i) => !avoid.has(i.key));
    if (fresh.length) return weightedPick(fresh, random);
  }
  return weightedPick(items, random);
}

// ---------- 3. 山場と本人の言葉 ----------

// 山場の場面を、写真・動画の並びのいちばん最後へ動かす（ほかは時間順のまま）。山場がなければそのまま。
export function peakLast<T extends { media_id: string }>(scenes: T[], peakMediaId: string | null): T[] {
  if (!peakMediaId) return scenes;
  const peak = scenes.find((s) => s.media_id === peakMediaId);
  if (!peak) return scenes;
  return [...scenes.filter((s) => s !== peak), peak];
}

// 場面の数に上限があるとき、山場を残したまま上限に収める。
export function keepPeakWithin<T>(scenes: T[], max: number, isPeak: (s: T) => boolean): T[] {
  if (scenes.length <= max) return scenes;
  const peak = scenes.find(isPeak);
  if (!peak) return scenes.slice(0, max);
  return [...scenes.filter((s) => s !== peak).slice(0, max - 1), peak];
}

// 山場・本人の言葉を先に残し、残りは撮った順の全体から均等に選ぶ。返す並びは変えない。
export function selectCoveredScenes<T extends { said?: boolean }>(scenes: T[], max: number, isPeak: (s: T) => boolean): T[] {
  if (scenes.length <= max) return scenes;
  const chosen = new Set(scenes.filter(isPeak));
  const fill = (pool: T[]) => {
    const count = Math.min(Math.max(0, max - chosen.size), pool.length);
    for (let i = 0; i < count; i++) chosen.add(pool[count === 1 ? 0 : Math.round(i * (pool.length - 1) / (count - 1))]);
  };
  fill(scenes.filter((s) => s.said && !chosen.has(s)));
  fill(scenes.filter((s) => !chosen.has(s)));
  return scenes.filter((s) => chosen.has(s));
}

// 空白・かぎかっこ・句読点のちがいは無視して比べる。
export const normalizeSaid = (text: string) => text.replace(/[\s「」『』""''、。,.!?！？…・〜~]/g, "");

export const sentencesOf = (text: string) =>
  (text.match(/[^。！？!?\n]+(?:[。！？!?]+[」』”"]*|(?=\n|$))/gu) ?? [])
    .map((s) => s.trim())
    .filter((s) => [...s].length >= 4 && s.length <= 120);

const bigrams = (text: string) => {
  const chars = [...normalizeSaid(text)];
  const set = new Set<string>();
  for (let i = 0; i < chars.length - 1; i++) set.add(chars[i] + chars[i + 1]);
  return set;
};

// 動画の「本人の言葉」は、本人が本当に言った一文だけ。AIが言いかえていたら、本人の発言の中でいちばん近い一文に置きかえる。
// どの発言にも近くなければ null（呼ぶ側で、いちばん気持ちのこもった一文などに切りかえる）。
export function verbatimQuote(quote: string, utterances: string[]): string | null {
  const target = normalizeSaid(quote);
  const sentences = utterances.flatMap(sentencesOf);
  const exact = sentences.find((s) => normalizeSaid(s) === target);
  if (exact) return exact;
  // 部分一致でも一文全体を返す。「楽しかったわけじゃない」の否定などを切り落とさない。
  const containing = target.length >= 4 ? sentences.find((s) => normalizeSaid(s).includes(target)) : null;
  if (containing) return containing;
  const wanted = bigrams(quote);
  if (wanted.size === 0) return null;
  let best: { sentence: string; score: number } | null = null;
  for (const sentence of sentences) {
    const got = bigrams(sentence);
    let shared = 0;
    for (const b of wanted) if (got.has(b)) shared++;
    const score = shared / Math.max(wanted.size, got.size);
    if (!best || score > best.score) best = { sentence, score };
  }
  return best && best.score >= 0.35 ? best.sentence : null;
}

// はじまり・おわりに出す本人の一文は、近い文への置きかえもしない。本人の発言に、そのまま（または一文の一部として）あるときだけ、その一文全体を返す。
// 1つの発言の中で続けて言った2〜3文にまたがるときは、その続きの文全体を返す（本人が言ったとおりの並び。別々の発言はつなげない）。
export function exactSentence(quote: string, utterances: string[]): string | null {
  const target = normalizeSaid(quote);
  if ([...target].length < 4) return null;
  const sentences = utterances.flatMap(sentencesOf);
  const one = sentences.find((s) => normalizeSaid(s) === target) ?? sentences.find((s) => normalizeSaid(s).includes(target));
  if (one) return one;
  for (const utterance of utterances) {
    const parts = sentencesOf(utterance);
    for (let size = 2; size <= 3; size++) {
      for (let i = 0; i + size <= parts.length; i++) {
        const run = parts.slice(i, i + size);
        if (normalizeSaid(run.join("")).includes(target)) return run.join("");
      }
    }
  }
  return null;
}

// 前の話を指す言葉・つなぎの言葉で始まる文（「それがなんか一番よかった」「でも夕日はよかった」）。動画の中で1文だけ出すと、何の話か分からない。
export const needsContext = (text: string) => /^(それ|そこ|そう|そっち|そんな|でも|だけど|けど|だから|それで|で、|あと|なので|しかも|ただ、)/u.test(text.trim());

// 2つの一文が同じ話か（同じ文、または片方がもう片方を含む）。動画の中で本人の同じ言葉を2回見せないために使う。
export function sameSaying(a: string, b: string): boolean {
  const x = normalizeSaid(a);
  const y = normalizeSaid(b);
  return !!x && !!y && (x.includes(y) || y.includes(x));
}

// ---------- 4. 本人に見せない行 ----------

// REMORIは英語で話さない。AIが自分への注意書き（"Wait, the photo tag must be at start..." など）を
// 本文に書いてしまったときに、その行を本人に見せないための判定。日本語の文に英単語が少し入るだけなら見せる。
// 写真タグ・箇条書き記号の後の最初の文字で、流してよい行か見分ける。
const TOKENS = /\[\[(?:photo:\d+|pick)\]\]/g;
const firstLetter = (line: string) => line.replace(TOKENS, "").match(/[A-Za-z぀-ヿ一-鿿]/u)?.[0];
export function isMetaLine(line: string): boolean {
  if (!/[A-Za-z]/.test(firstLetter(line) ?? "")) return false;
  const text = line.replace(TOKENS, "");
  const ascii = (text.match(/[A-Za-z]/g) ?? []).length;
  const japanese = (text.match(/[぀-ヿ一-鿿]/g) ?? []).length;
  // 日本語が1文字もない英字の行は、短くても注意書き（10/18 通し確認で「Ask why.」が出た。REMORIは英語で話さない）
  if (japanese === 0 && ascii >= 2) return true;
  return ascii >= 8 && ascii > japanese * 2;
}

// 未完成の写真タグは、後続のチャンクが届くまで止める。最後まで未完成なら表示しない。
function completePhotoPrefix(line: string, final: boolean): string {
  const start = line.lastIndexOf("[");
  if (!final && start === line.length - 1) {
    const pair = line.lastIndexOf("[[");
    return line.slice(0, pair === start - 1 ? pair : start);
  }
  const pair = line.lastIndexOf("[[");
  if (pair >= 0) {
    const tail = line.slice(pair);
    if ("[[photo:".startsWith(tail) || /^\[\[photo:[^\]]*\]?$/.test(tail) || ("[[pick]]".startsWith(tail) && tail !== "[[pick]]")) return line.slice(0, pair);
  }
  return line;
}

// 日本語の行はすぐ流し、英字で始まる行だけ判定が終わるまで止める。
// 保存用もこの処理を通し、チャンクの区切りや空行で表示と履歴が食い違わないようにする。
export function createLineFilter(emit: (text: string) => void) {
  let line = "";
  let sent = 0;
  let mode: "pass" | "hold" | null = null;
  let whitespace = "";
  let started = false;
  const write = (text: string) => {
    for (const ch of text) {
      if (/\s/u.test(ch)) {
        whitespace += ch;
      } else {
        if (started && whitespace) emit(whitespace.replace(/\n{3,}/g, "\n\n"));
        whitespace = "";
        started = true;
        emit(ch);
      }
    }
  };
  const finishLine = (newline: boolean) => {
    const safe = completePhotoPrefix(line, true);
    if (mode !== "hold" || !isMetaLine(safe)) {
      write(safe.slice(sent));
      if (newline) write("\n");
    }
    line = "";
    sent = 0;
    mode = null;
  };
  return {
    push(delta: string) {
      for (const ch of delta.replace(/\r/g, "")) {
        if (ch === "\n") { finishLine(true); continue; }
        line += ch;
        const safe = completePhotoPrefix(line, false);
        if (mode === null) {
          const first = firstLetter(safe);
          if (first) mode = /[A-Za-z]/.test(first) ? "hold" : "pass";
        }
        if (mode === "pass") {
          write(safe.slice(sent));
          sent = safe.length;
        }
      }
    },
    flush() { finishLine(false); whitespace = ""; },
  };
}

export function stripMetaLines(text: string): string {
  let clean = "";
  const filter = createLineFilter((part) => { clean += part; });
  filter.push(text);
  filter.flush();
  return clean;
}
