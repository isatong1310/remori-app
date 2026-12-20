import "server-only";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { anthropic, MODELS, supabase } from "../clients";
import { logUsage } from "../usage";
import { MEMORY_COLUMNS, type MemoryRow } from "../memories";
import { isStartText, loadHistory, REACTION_PREFIX } from "./history";
import { WRAP_TEXT } from "./turn";
import { AXES, AXIS_KEYS, answerStyle, verbatimQuote, type AnswerStyle, type Axes } from "./signals";
import type { SessionPlan } from "./session-plan";
import { COMPANION_LABELS } from "@/lib/trip";
import { logError } from "../log";
import { releaseCarriedQuestion, saveCarriedAnswer } from "../kizuki/talk";
import { ownWords } from "./turn";
import { exactSentence } from "./signals";
import { carriedReplies } from "./carried";
import { boundedNote, safeCard } from "./memory-layers";
import { ensureBookSummary } from "../book-summary";
import { rebuildHypothesisNote } from "./hypothesis-note";

// 旅が積もるほど深まる振り返りのための記録。
// 1. 旅の記録カード：振り返りが終わった旅を、決まった項目で整理する（旅どうしを同じ物差しで比べるため）
// 2. 1冊のまとめ：6つの旅を結んだ本ごとに別保存（book-summary.ts）。
// 3. 記憶ノート：AIの仮説と本人の回答を区別する。AIへは6項目・根拠各2旅まで。
// 会話へ渡す量はlayer-context.ts・memory-layers.tsで制限する。
//
// 本人が確かめたこと（「この旅のあなた」への反応と言い直し）と本人の引用は、AIの要約に任せない。
// 反応・言い直しはDB（insights）の値をそのまま使い、引用は本人の実際の発言に含まれるものだけを残す。

const DONE_STATUSES = ["simmering", "served"];

// AIに作らせる部分（場面の要約）。本人の反応はここに含めない。
export const CardDraftSchema = z.object({
  summary: z.string().describe("どんな思い出だったかを1〜2文で"),
  best_moment: z.string().describe("本人がいちばん「時間が止まってほしい」と思った瞬間。話に出なければ空文字"),
  happening: z.string().describe("予定どおりにいかなかったことと、そのとき本人がどうしていたか。話に出なければ空文字"),
  expectation_gap: z.string().describe("その前の想像と実際の違い。話に出なければ空文字"),
  companions_side: z.string().describe("一緒にいた人の新しい一面（ひとりのときなら、ひとりだからこそできたこと）。話に出なければ空文字"),
  notable: z.array(z.string()).describe("そのほかの印象的な場面や気づき（終わったあとに考えたこと、意外な自分、次にしたいことなど）。最大3つ。なければ空"),
  quotes: z.array(z.string()).describe("本人の発言の中から、印象的な一文を一字一句そのまま抜き出す。最大3つ"),
  mood: z.object({
    temperature: z.number().int().min(1).max(5).nullable().describe("思い出の気持ちの温度。1（落ち着いた）〜5（とても熱い）。会話から分からなければnull"),
    word: z.string().describe("気持ちを表す短い言葉"),
  }),
  // 変化の物差し（signals.ts）。旅どうしを同じ選択肢で比べるため、自由な文章とは別に決まった言葉で残す。
  axes: z
    .object({
      role: z.enum(AXES.role.options).describe("この思い出での本人の役まわり。会話から分からなければ「わからない」"),
      valued: z.enum(AXES.valued.options).describe("この思い出で本人がいちばん大事にしていたもの。分からなければ「わからない」"),
      unplanned: z.enum(AXES.unplanned.options).describe("予定どおりにいかなかったときの本人の動き。予定外のことがなければ「なかった」、分からなければ「わからない」"),
      after: z.enum(AXES.after.options).describe("終わったあとの本人の気持ち。分からなければ「わからない」"),
    })
    .describe("会話で本人が話したことだけから選ぶ。推測で埋めない"),
  keep_reason: z.string().describe("この思い出（この場面）を残しておきたい理由として、本人が言葉にしたこと。本人の言い方に近く1文で。話に出なければ空文字"),
  effective_question: z.string().describe("台本の問い（候補のkey）のうち、本人がいちばん長く・気持ちをこめて答えたもののkey。分からなければ空文字"),
  // たとえ話で持ってきた問いへの答え（2026-10-22〜）。台本に問いがないときは、said は空文字・leaning は unclear
  carry_answer: z
    .object({
      said: z.string().describe("持ってきた問いに本人が答えた一文を、「本人：」の発言から一字一句そのまま。答えていなければ空文字"),
      leaning: z.enum(["a", "b", "both", "neither", "unclear"]).describe("本人の答えが、問いのAとBのどちら寄りか。a＝A、b＝B、both＝どっちも、neither＝どっちでもない、unclear＝分からない・答えていない"),
    })
    .describe("下の「持ってきた問い」への本人の答え。問いがなければ said は空文字、leaning は unclear"),
});

type Reaction = "yes" | "partly" | "no";
type CardDraft = z.infer<typeof CardDraftSchema>;

// 物差し・効いた問い・答え方は 2026-10-15 に足した。それより前のカードにはないので、読むときは無い場合も考える。
export type TripCard = Omit<CardDraft, "axes" | "effective_question" | "keep_reason" | "carry_answer"> & {
  axes?: Axes;
  effective_question?: string;
  keep_reason?: string;
  answer_style?: AnswerStyle | null;
  // 本人の反応・言い直し。訂正した仮説のlabelとsentenceは派生カードに残さない。
  confirmed_self: { label: string; sentence: string; reaction: Reaction; own_words: string } | null;
};

// 画面へ返す本人確認済みの部分。仮説と状態はHypothesisNoteで別に管理する。
export type OwnerNote = { tendencies: { text: string; trips: string[] }[]; changes: string[] };

// 本人が確かめた「この旅のあなた」を、次の振り返りで使える形にする。
// - 合ってる：REMORIの仮説をそのまま本人の姿として使う
// - ちょっと違う・違う：仮説は使わず、本人の言い直しだけを使う（言い直しがなければ何も使わない）
export function confirmedSelfText(card: TripCard): string | null {
  const self = card.confirmed_self;
  if (!self) return null;
  if (self.reaction === "yes") return `「${self.label}」（${self.sentence}）※本人が「合ってる」と答えた${self.own_words ? `／本人の補足：「${self.own_words}」` : ""}`;
  if (self.own_words) return `本人の言い直し：「${self.own_words}」※本人が訂正した仮説は使わない`;
  return null;
}

type HistoryMessages = Awaited<ReturnType<typeof loadHistory>>;

export function userUtterances(history: HistoryMessages): string[] {
  const texts: string[] = [];
  for (const message of history) {
    if (message.role !== "user") continue;
    const blocks = typeof message.content === "string" ? [{ type: "text" as const, text: message.content }] : message.content;
    const seen = new Set<string>();
    for (const block of blocks) {
      const text = block.type === "text" ? block.text : block.type === "tool_result" && typeof block.content === "string" ? block.content : null;
      if (!text || isStartText(text) || text === WRAP_TEXT) continue;
      // 選択肢のラベルは本人の発言ではない。同じ返信が複数のtool_resultに入っていても1回だけ数える。
      // 写真をさわって選んだしるし（[[photo:3]]）は言葉ではないので、引用・答えの長さに数えない。
      const own = (text.startsWith(REACTION_PREFIX) ? text.split("\n").slice(1).join("\n") : text).replace(/\[\[photo:\d+\]\]/g, "").trim();
      if (own && !seen.has(own)) { texts.push(own); seen.add(own); }
    }
  }
  return texts;
}

// 動画と同じく、句読点・否定も含めて実際の一文へ戻す。
function verifiedQuotes(quotes: string[], utterances: string[]): string[] {
  return [...new Set(quotes.map((q) => verbatimQuote(q, utterances)).filter((q): q is string => q !== null))].slice(0, 3);
}

// 振り返りが終わった旅の記録カードを作って保存する。
export async function buildTripCard(memory: MemoryRow): Promise<TripCard> {
  const [history, insightsResult, planResult] = await Promise.all([
    loadHistory(memory.id),
    supabase.from("insights").select("hypothesis, reaction, user_words").eq("memory_id", memory.id).order("created_at"),
    supabase.from("memories").select("session_plan").eq("id", memory.id).single(),
  ]);
  if (insightsResult.error) throw insightsResult.error;
  if (planResult.error) throw planResult.error;
  // 「効いた問い」の候補：この振り返りの台本で使った最初の聞き方と、必ず聞く2つ。
  const plan = planResult.data.session_plan as SessionPlan | null;
  const asked = plan ? [plan.opening, ...plan.questions] : [];
  const keepAsked = plan?.keep?.text ?? "";
  const carry = plan?.carry ?? null;
  const carryReplies = carry ? carriedReplies(history, carry) : [];

  const response = await anthropic.messages.parse({
    model: MODELS.tripCard,
    max_tokens: 4000,
    messages: [
      {
        role: "user",
        content: `次は、思い出の振り返りの会話の記録です。この思い出の「記録カード」を作ってください。
会話に出てこないことは作らず、空文字にしてください。quotes は「本人：」の発言から一字一句そのまま抜き出してください。
axes（物差し）は、本人が話したことだけから選んでください。分からないものは「わからない」にします。
effective_question は、下の「台本の問い」のうち、本人がいちばん長く・気持ちをこめて答えたもののkeyを1つ（なければ空文字）。
keep_reason は、下の「残したい理由の聞き方」でREMORIがたずねたときの本人の答えと、そのあと「なんでだろう？」と重ねて聞いたときの答えから作ってください（本人の言い方に近く1文。答えていなければ空文字）。
${keepAsked ? `
# 残したい理由の聞き方（この振り返りで使ったもの）
${keepAsked}
` : ""}
${carry ? `
# 持ってきた問い（carry_answer に使う）
「${carry.question}」（A＝「${carry.sides[0]}」、B＝「${carry.sides[1]}」）
この問いの直後の本人の返事：${JSON.stringify(carryReplies)}
carry_answerは、この直後の返事だけから抜き出す。空配列ならsaidは空文字、leaningはunclear。他の本人の発言を代わりに使わない。
` : ""}
# 台本の問い（key：中身）
${asked.length ? asked.map((q) => `- ${q.key}：${q.text}`).join("\n") : "（なし）"}

# 思い出の情報
「${memory.title}」／${memory.start_date}〜${memory.end_date}／${memory.place_name}／${
          memory.companions ? COMPANION_LABELS[memory.companions] : "同行者不明"
        }${memory.companions_note ? `（${memory.companions_note}）` : ""}

# 会話
${userUtterances(history).map(s => `本人：${s}`).join("\n")}`,
      },
    ],
    output_config: { format: zodOutputFormat(CardDraftSchema) },
  });
  await logUsage("trip_card", response, { memoryId: memory.id, ownerId: memory.owner_id });
  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("記録カードを作れませんでした");

  // 「この旅のあなた」は、本人が反応した最後の仮説を、DBの値のまま使う。
  const answered = insightsResult.data.filter((i) => i.reaction !== null).at(-1);
  const [label, sentence] = answered ? (answered.hypothesis as string).split("｜") : [];
  const { carry_answer: carryAnswer, ...draft } = response.parsed_output;
  const utterances = userUtterances(history);
  // 持ってきた問いへの答え：本人の発言にそのままある一文だけを残す（言いかえは残さない）。
  // 保存に失敗したら、カードも作らずに投げる（カードのない旅は、次の振り返りのはじめに catchUpMemories が答えごと作り直す・10/22 Codexの見直し⑦）。
  // 台本に問いがあるのは、表があって問いを取れたときだけなので、表がまだないときに振り返りが止まることはない
  if (carry && plan) {
    const declined = carryReplies.some(s => /話したくない|答えたくない|聞かないで|その問いはいい|その質問はいい|やめて/u.test(s));
    const said = !declined && carryAnswer?.said ? exactSentence(carryAnswer.said, ownWords(carryReplies)) : null;
    // 答えが本人の言葉で残らなかったら「答えた」にせず、次の旅でもう一度聞く
    if (said && carryAnswer) await saveCarriedAnswer(carry.id, memory.id, said, carryAnswer.leaning);
    else await releaseCarriedQuestion(carry.id, memory.id);
    const { error } = await supabase.from("memories").update({ session_plan: { ...plan, carryVisit: { questionId: carry.id, state: declined ? "declined" : said ? "answered" : carryReplies.length ? "unanswered" : "not_asked" } } }).eq("id", memory.id);
    if (error) throw error;
  }
  const card: TripCard = safeCard({
    ...draft,
    effective_question: asked.some((q) => q.key === draft.effective_question) ? draft.effective_question : "",
    answer_style: answerStyle(utterances)?.style ?? null,
    quotes: verifiedQuotes(draft.quotes, utterances),
    confirmed_self: answered
      ? { label: label ?? "", sentence: sentence ?? "", reaction: answered.reaction as Reaction, own_words: answered.user_words ?? "" }
      : null,
  });

  const { error } = await supabase
    .from("trip_cards")
    .upsert({ memory_id: memory.id, card, updated_at: new Date().toISOString() });
  if (error) throw error;
  return card;
}

export const axesText = (axes: Axes) => AXIS_KEYS.map((key) => `${AXES[key].label}「${axes[key]}」`).join("／");

// 仮説の発見と本人による確かめを分ける（hypothesis-note.ts）。
export async function rebuildOwnerNote(ownerId: string): Promise<OwnerNote | null> {
  const note = await rebuildHypothesisNote(ownerId);
  return note ? boundedNote(note) : null;
}

// 振り返りが終わったあとに、記録カード → 記憶ノートの順で更新する（応答を返したあとに裏で動かす）。
// 失敗しても、次の振り返りのはじめに catchUpMemories がやり直す。
export async function rememberTrip(memory: MemoryRow) {
  try {
    await buildTripCard(memory);
    const page = await supabase.from("pages").select("book_id").eq("id", memory.page_id).maybeSingle();
    if (page.data?.book_id) await ensureBookSummary(memory.owner_id, page.data.book_id);
    await rebuildOwnerNote(memory.owner_id);
  } catch (error) {
    logError("rememberTrip failed", error);
  }
}

// 記憶ノートが、いちばん新しい記録カードより古いか（カードは作れたのにノートの作り直しだけ失敗したとき）。
async function noteIsBehind(ownerId: string) {
  const [cards, note] = await Promise.all([
    supabase
      .from("trip_cards")
      .select("updated_at, memories!inner(owner_id)")
      .eq("memories.owner_id", ownerId)
      .order("updated_at", { ascending: false })
      .limit(1),
    supabase.from("owner_notes").select("updated_at, note").eq("owner_id", ownerId).maybeSingle(),
  ]);
  if (cards.error) throw cards.error;
  if (note.error) throw note.error;
  const newest = cards.data?.[0]?.updated_at;
  if (!newest) return false;
  return !note.data || note.data.note?.version !== 3 || Date.parse(note.data.updated_at) < Date.parse(newest);
}

// 振り返りが終わっているのに記録カードがない旅（前回の作成に失敗した旅など）を作り直す。
// 1つでも作れたら、またはノートの作り直しだけ前に失敗していたら、記憶ノートも作り直す。
// 振り返りのはじめに呼び、REMORIが抜けのない記憶で話せるようにする。
export async function catchUpMemories(ownerId: string, exceptMemoryId: string) {
  const { data, error } = await supabase
    .from("memories")
    .select(`${MEMORY_COLUMNS}, trip_cards(memory_id)`)
    .eq("owner_id", ownerId)
    .neq("id", exceptMemoryId)
    .in("status", DONE_STATUSES);
  if (error) throw error;

  const hasCard = (cards: unknown) => (Array.isArray(cards) ? cards.length > 0 : !!cards);
  const missing = (data as unknown as (MemoryRow & { trip_cards: unknown })[]).filter((m) => !hasCard(m.trip_cards));
  let built = 0;
  for (const memory of missing) {
    try {
      await buildTripCard(memory);
      built++;
    } catch (cardError) {
      logError(`catchUpMemories: card failed ${memory.id}`, cardError);
    }
  }
  const behind = built > 0 || (await noteIsBehind(ownerId).catch((checkError) => {
    logError("catchUpMemories: note check failed", checkError);
    return false;
  }));
  if (behind) {
    try {
      await rebuildOwnerNote(ownerId);
    } catch (noteError) {
      logError("catchUpMemories: note failed", noteError);
    }
  }
}
