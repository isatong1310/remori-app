import type Anthropic from "@anthropic-ai/sdk";
import { normalizeSaid } from "./signals";
import { heavyStory } from "../kizuki/shapes";

type Message = Anthropic.Beta.BetaMessageParam;
type Carry = { question: string; sides: [string, string] };
const textOf = (m: Message) => typeof m.content === "string" ? m.content : m.content.flatMap(b => b.type === "text" ? [b.text] : b.type === "tool_result" && typeof b.content === "string" ? [b.content] : []).join("\n");
export const carriedQuestionAsked = (history: Message[], carry: Carry) => history.some(m => m.role === "assistant" && normalizeSaid(textOf(m)).includes(normalizeSaid(carry.question)));

// 場面が語られたあとだけ候補にする。回数を理由に問いを割り込ませない。
// 問いをそのまま1回載せることで、再開時も会話ログだけから聞いたか確かめられる。
export function carriedTurnGuide(history: Message[], carry?: Carry): string | null {
  if (!carry) return null;
  if (carriedQuestionAsked(history, carry)) return "持ってきた問いはもう聞いた。答えが短い・どっちも・わからないでも聞き直さず、ほかの振り返りへ進む。";
  const users = history.filter(m => m.role === "user");
  if (users.some(m => /話したくない|聞かないで|答えたくない|その問いはいい|その質問はいい|やめて/u.test(textOf(m)))) return "本人が問いを断った。理由を聞かずすぐ引き、持ってきた問いはこの思い出では聞かない。";
  if (users.some(m => heavyStory(textOf(m)))) return "重い話が出たので、持ってきた問いは今回は聞かない。深掘りしない。";
  const proposed = history.some(m => m.role === "assistant" && typeof m.content !== "string" && m.content.some(b => b.type === "tool_use" && b.name === "propose_insight"));
  if (proposed || users.length < 4 || users.some(m => textOf(m).includes("【結ぶ】"))) return null;
  return `持ってきた問い「${carry.question}」は、本人が今話した具体的な場面と自然につながるquestionの回だけ、その場面を短く受けて原文のまま1回聞いてよい。聞くときは[[question:carried_question]]を付ける。この答えは前の回答との比較と次の自己理解に使う。回数に達しただけでは聞かない。つながらないなら見送り、通常の振り返りを続ける。関連を作るための場面・内面を足さない。聞くときはほかの質問と重ねない。どっちも・どちらでもないを選び直させない。理由を聞く場合に答えの選択肢を用意しない。拒まれたらすぐ引く。`;
}

// 別の質問への答えを、持ってきた問いの答えにしない。すぐ次の本人の発言だけを照合候補にする。
export function carriedReplies(history: Message[], carry: Carry): string[] {
  for (let i = 0; i < history.length - 1; i++) {
    if (history[i].role !== "assistant" || !normalizeSaid(textOf(history[i])).includes(normalizeSaid(carry.question))) continue;
    const next = history[i + 1];
    return next.role === "user" ? [textOf(next)] : [];
  }
  return [];
}
