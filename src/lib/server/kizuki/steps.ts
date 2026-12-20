// たとえ話の4つの段と、最後に本人が持っていく問いの確かめ。設計は docs/inner-design/kizuki.md。
// 2つの素材（傘・性格）に共通していた動き：
//   たとえ（自分ではないものの話から入り、条件を1つずつ足して、答えが動く所を探す）
//   → じぶんへ（同じ形を本人の出来事に重ねる。ずれは指摘せず、並べて返す）
//   → ふたつとも（重なっていた2つを分けて、どちらも本人のものとして受けとめる）
//   → 問いを持っていく（2つから選ぶ問いで終える。答えは言わない。次の出来事でREMORIが聞く）
// DBにもAIにもふれないので server-only を付けない（テストから直接読む）。

import { normalizeSaid } from "../cooking/signals";
import { HEAVY } from "./shapes";
import { hasInternalInstruction } from "../cooking/reply-check";

export const choseBothOrNeither = (words: string[]) => words.some(s => /どっちも|どちらも|両方|二つとも|ふたつとも|どちらでもない|どっちでもない|二択じゃ|二択では/u.test(s));
export const commonQuestion = (sides: [string, string]) => `${sides[0]}と${sides[1]}に共通しているのは何だろう？`;
export const isCommonQuestion = (question: string) => /共通|重な|どちらにも|両方に/u.test(question) && !/どっち|どちらを|それとも/u.test(question);

export const STEPS = ["metaphor", "bridge", "both", "choice"] as const;
export type Step = (typeof STEPS)[number];
export type Phase = "invite" | Step | "done" | "declined";

// 1つの段で本人が話す回数のめやす。こえたら、サーバーが次の段へ進める（会話が長くなりすぎない・費用の天井）。
export const STEP_TURNS: Record<Step, number> = { metaphor: 3, bridge: 2, both: 2, choice: 1 };
// 1回のたとえ話で本人が話す回数の天井（さそいへの「いいよ」をふくむ）。届いたら問いを作って終える
export const MAX_USER_TURNS = 8;

const STEP_NAME: Record<Step, string> = { metaphor: "1. たとえ", bridge: "2. じぶんへ", both: "3. ふたつとも", choice: "4. 問いを持っていく" };

const STEP_HOW: Record<Step, string> = {
  metaphor:
    "自分ではないもの（物・誰か・ぼく自身）の話で聞く。本人が答えたら、条件を1つだけ足してもう一度聞く（「じゃあ、〜だとしたら？」「〜だったとしても？」）。答えが動いた所を短く拾う。動いたら、または本人がのってこなければ、次の段へ",
  bridge:
    "たとえと同じ形を、これまでの出来事をまとめて見たときに重なるもの（くり返し出ていること・前とちがってきたこと）に重ねて聞く（「それって、きみの思い出にもある？」）。材料の「ぼくが気づいていること」は仮説として確かめてから使う。たとえのときの答えと、自分のときの答えがちがっても指摘しない。2つを並べて返すだけ。ふだんの毎日にも同じことがあるかは、聞くなら1回だけ",
  both:
    "1つに見えていたものを2つに分ける問いを1つ（「〇〇と△△って、同じかな？」）。本人が言った2つを、どちらも本人のものとして受けとめる。どちらが正しいとも、どうするべきとも言わない",
  choice:
    "offer_question を呼ぶ。本人が会話で言った2つの言葉で問いを1つ作る。本人が両方・どちらでもないと答えたら、選び直させず「AとBに共通しているのは何だろう？」の形にする。発言は短く、答えはいま求めない",
};

const nextOf = (step: Step): Step | null => STEPS[STEPS.indexOf(step) + 1] ?? null;

// 本人の新しい発言を受けて、この返事をどの段で考えるか。段の回数か全体の天井をこえたら、サーバーが先へ進める。
// turnsInStep：いまの段で、本人がもう話した回数（今回の発言はふくまない）。totalTurns：全体で本人が話した回数（今回をふくむ）
export function stepForReply(step: Step, turnsInStep: number, totalTurns: number): { step: Step; forced: boolean } {
  if (totalTurns >= MAX_USER_TURNS && step !== "choice") return { step: "choice", forced: true };
  if (turnsInStep >= STEP_TURNS[step]) {
    const next = nextOf(step);
    if (next) return { step: next, forced: true };
  }
  return { step, forced: false };
}

// REMORIが段を進めたいとき（next_step）。先へ進むときだけ受け付ける（戻らない・同じ段のままにしない）。
export function acceptStep(current: Step, to: string): Step | null {
  const target = STEPS.indexOf(to as Step);
  return target > STEPS.indexOf(current) ? (to as Step) : null;
}

// 毎回の返事の前にREMORIに渡す、運営からの合図（本人には見せない）。
export function stepGuide(step: Step, turnsInStep: number, totalTurns: number, forced: boolean): string {
  const left = Math.max(0, STEP_TURNS[step] - turnsInStep - 1);
  const lines = [
    `運営からの合図（本人には見せない）：いまの段は「${STEP_NAME[step]}」。${STEP_HOW[step]}。`,
  ];
  if (forced) lines.push(step === "choice" ? "話す回数の天井に届いたので、この返事で問いを作って終える。" : "前の段の回数をこえたので、この返事から新しい段の最初の問いにする（next_step は呼ばなくてよい）。");
  else if (step !== "choice") {
    const next = nextOf(step);
    lines.push(left > 0 && next ? `この段で本人が話すのは、あと${left}回まで。区切りがついたら、この返事で next_step（to: "${next}"）を呼び、発言を新しい段の最初の問いにする。` : `この返事で next_step（to: "${next}"）を呼び、発言を新しい段の最初の問いにする。`);
  }
  lines.push(`本人が話した回数：全体で${totalTurns}回（天井は${MAX_USER_TURNS}回）。`);
  return lines.join("");
}

// ---------- 問いの確かめ ----------

// pairOrder：2つの言葉が、形の「重なりやすい2つ」と同じ順か逆か（分からなければ null・変化のくらべには使わない）
export type Offer = { sides: [string, string]; question: string; pairOrder: "same" | "reversed" | null };

// 「べき」「正しい」「〜したほうがいい」のような、答えや評価をふくむ言葉（REMORIは答えを言わない）
const JUDGING = /べき|正し|間違|まちが|ほうがいい|方がいい|しなさい|ダメ|だめ|ちゃんと/u;
const SIDE_MAX = 20;

const strip = (text: string) => text.trim().replace(/^[「『“"]+|[」』”"]+$/g, "").trim();

const grams = (text: string) => {
  const chars = [...normalizeSaid(text)];
  const set = new Set<string>();
  for (let i = 0; i < chars.length - 1; i++) set.add(chars[i] + chars[i + 1]);
  return set;
};

// 片方の言葉が、会話のどこかの一文に、どれくらいふくまれているか（0〜1。言葉の側の2文字の組の割合）
export function grounding(side: string, sentences: string[]): number {
  const want = grams(side);
  if (want.size === 0) return 0;
  let best = 0;
  for (const sentence of sentences) {
    const got = grams(sentence);
    let shared = 0;
    for (const g of want) if (got.has(g)) shared++;
    best = Math.max(best, shared / want.size);
  }
  return best;
}

const GROUNDED = 0.6;

// REMORIが作った問いを確かめる。2つの言葉は会話に出た言葉で（少なくとも片方は本人の言葉）、問いに両方そのまま入り、答えや評価をふくまない。
// own：本人の発言（引用・伝聞を除いた本人の文）。all：会話のすべての発言（REMORIの言い方に本人がうなずいたものも使えるように）
export function checkOffer(raw: { sides?: unknown; question?: unknown; matches_pair?: unknown }, own: string[], all: string[]): { ok: true; offer: Offer } | { ok: false; reason: string } {
  if (!Array.isArray(raw.sides) || raw.sides.length !== 2 || typeof raw.question !== "string") return { ok: false, reason: "形がちがう" };
  const sides = raw.sides.map((s) => (typeof s === "string" ? strip(s) : "")) as [string, string];
  const question = raw.question.trim();
  if ([question, ...sides].some(hasInternalInstruction)) return { ok: false, reason: "内部指示を本人に見せない" };
  for (const side of sides) {
    if ([...side].length < 2 || [...side].length > SIDE_MAX) return { ok: false, reason: `2つの言葉は2〜${SIDE_MAX}字` };
  }
  const [a, b] = sides.map(normalizeSaid);
  if (a === b || a.includes(b) || b.includes(a)) return { ok: false, reason: "2つの言葉が同じ" };
  const q = normalizeSaid(question);
  if (!q.includes(a) || !q.includes(b)) return { ok: false, reason: "問いに2つの言葉がそのまま入っていない" };
  if ([...question].length > 70 || !/[？?]$/u.test(question)) return { ok: false, reason: "問いは70字以内で、？で終える" };
  if (JUDGING.test(question)) return { ok: false, reason: "答えや評価の言葉（べき・正しい・ほうがいい など）が入っている" };
  if (HEAVY.test(question)) return { ok: false, reason: "重い言葉が入っている" };
  const inTalk = sides.map((s) => grounding(s, all));
  const inOwn = sides.map((s) => grounding(s, own));
  if (inTalk.some((g) => g < GROUNDED)) return { ok: false, reason: "2つの言葉は、会話に出た言葉から作る" };
  if (inOwn.every((g) => g < GROUNDED)) return { ok: false, reason: "少なくとも片方は、本人が言った言葉から作る" };
  if (choseBothOrNeither(own) && !isCommonQuestion(question)) return { ok: false, reason: "本人は二択を選んでいない。二つに共通していることを聞く形にする" };
  const pairOrder = /共通|重な|どちらにも|両方に/u.test(question) ? null : raw.matches_pair === "same" || raw.matches_pair === "reversed" ? raw.matches_pair : null;
  return { ok: true, offer: { sides, question, pairOrder } };
}

// ---------- 決まった言葉（AIを使わない。本人に見える言葉なので、本番に出す前に社長に確かめる） ----------

// さそいの言葉。毎回同じにならないよう、たとえ話の回数で回す
export const INVITES = ["これまでの思い出を、いっしょに見てみよう。きみが大切にしてきたことから、話してもいい？", "思い出を重ねて見えてきた、きみのこと。いっしょに確かめてみようか。", "これまでの思い出と、いまの気持ちを重ねてみよう。ぼくと話してみる？"];
export const inviteFor = (count: number) => INVITES[count % INVITES.length];

export const ACCEPT_TEXT = "いいよ";
export const CLOSINGS = {
  keep: "うん。次の思い出のとき、また聞くね。",
  rewrite: "きみの言葉で持っていこう。次の思い出のとき、また聞くね。",
  skip: "わかった。今日は、ここまで。話してくれてありがと。",
  declined: "わかった。また今度ね。",
  noOffer: "今日は、ここまで。話してくれてありがと。",
} as const;

// 本人が自分の言葉で書きかえた問い（「自分の言葉にする」）
export function checkOwnQuestion(text: string): string | null {
  const t = text.trim();
  if ([...t].length < 4 || [...t].length > 80 || HEAVY.test(t)) return null;
  return t;
}
