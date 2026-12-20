import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { supabase } from "../clients";
import { getSelfName } from "../owners";
import type { TripCard } from "../cooking/memory-note";
import { chooseShape, HEAVY, heavyStory, materialLines, safeOverview, type KizukiEvent, type Leaning, type Overview, type PreviousQuestion, type Seed } from "./shapes";
import { nextTalk, type Next, type TalkRow } from "./schedule";
import { CLOSINGS, inviteFor, type Offer, type Phase, type Step } from "./steps";
import { findChanges, type CarriedRecord, type Change } from "./changes";
import { boundedNote, hypothesisContext } from "../cooking/memory-layers";
import { loadHypothesisNote } from "../cooking/hypothesis-note";
import { relatedBookText } from "../book-summary";
import { confirmedInsightFromCard } from "./insight-anchor";

// たとえ話の読み書き（DB）。設計は docs/inner-design/kizuki.md。表は supabase/migrations/012_kizuki.sql。
// 記憶ノート（owner_notes）はAIが作り直すたびに上書きされるので、本人が選んだ問いと答えは別の表に残す。

const DONE_STATUSES = ["simmering", "served"];
const TALK_COLUMNS = "id, owner_id, about_memory_id, seed, phase, state, messages, outcome, created_at, updated_at, ended_at";

export type TalkState = {
  invite: string;
  turns: Partial<Record<Step, number>>; // 段ごとに本人が話した回数
  total: number; // 本人が話した回数（さそいへの「いいよ」をふくむ）
  heard: { step: Step; words: string }[]; // 段を進めたときに、REMORIが拾った本人の一言（本人の発言と照合できたものだけ）
  firstLine?: string; // 最初のたとえ（次のたとえ話で、同じたとえを使わないため）
  offer?: Offer; // 見せた問い
  retried?: boolean; // 問いの作り直しを1回したか
  clientIds?: string[]; // この会話で保存した本人の発言の送信ID（送り直しの二重保存を防ぐ。別の端末の発言をはさんでも見分ける。本人が話すのは8回までなので多くならない）
};

export type Talk = {
  id: string;
  owner_id: string;
  about_memory_id: string | null;
  seed: Seed;
  phase: Phase;
  state: TalkState;
  messages: Anthropic.Beta.BetaMessageParam[];
  outcome: { offer: Offer | null; choice: "keep" | "rewrite" | "skip" | null; question: string | null } | null;
  created_at: string;
  updated_at: string;
  ended_at: string | null;
};

const one = <T>(value: T | T[] | null | undefined): T | null => (Array.isArray(value) ? (value[0] ?? null) : (value ?? null));

// REMORIが覚えている出来事（いまは結んだ旅）。本人の言葉そのもの（本の中で話したこと）は持たせない。
export async function loadEvents(ownerId: string): Promise<KizukiEvent[]> {
  const { data, error } = await supabase
    .from("memories")
    .select("id, title, start_date, companions, trip_cards(card), recipes(created_at)")
    .eq("owner_id", ownerId)
    .in("status", DONE_STATUSES);
  if (error) throw error;
  const events: KizukiEvent[] = [];
  for (const row of data as unknown as { id: string; title: string | null; start_date: string | null; companions: string | null; trip_cards: unknown; recipes: unknown }[]) {
    const recipe = one(row.recipes as { created_at: string } | { created_at: string }[] | null);
    if (!recipe) continue; // 構成ができていない（まだ結べていない）
    const card = one(row.trip_cards as { card: TripCard } | { card: TripCard }[] | null)?.card ?? null;
    const self = card?.confirmed_self;
    // 本の中の言葉そのもの（本人の言い直し・本人の言葉を引用した仮説の文）は、REMORIの底の材料に入れない。本人が「合ってる」と答えた名前だけ（10/22 Codexの見直し⑧）
    const confirmed = self?.reaction === "yes" && self.label ? `「${self.label}」という姿に、本人が「合ってる」と答えた` : null;
    const text = card ? [card.summary, card.best_moment, card.happening, card.keep_reason, ...(card.quotes ?? []), self?.own_words].filter(Boolean).join("\n") : "";
    const bookWords = [...(card?.quotes ?? []), self?.own_words ?? "", self?.sentence ?? ""].filter((w) => w.trim());
    events.push({
      id: row.id,
      kind: "trip",
      title: row.title?.trim() || "思い出",
      date: row.start_date,
      boundAt: recipe.created_at,
      together: row.companions === "solo" ? "solo" : row.companions ? "with" : null,
      axes: card?.axes ?? null,
      keepReason: card?.keep_reason ?? "",
      confirmedSelf: confirmed,
      confirmedLabel: self?.reaction === "yes" && self.label ? self.label : null,
      confirmedInsight: confirmedInsightFromCard(self),
      gap: card?.expectation_gap ?? "",
      happening: card?.happening ?? "",
      moment: card?.best_moment ?? "",
      summary: card?.summary ?? "",
      heavy: heavyStory(text),
      bookWords,
      cardReady: card !== null,
      correction: self?.reaction === "partly" || self?.reaction === "no" ? self.own_words : undefined,
    });
  }
  return events;
}

async function loadTalkRows(ownerId: string) {
  const { data, error } = await supabase.from("kizuki_talks").select(TALK_COLUMNS).eq("owner_id", ownerId).order("created_at", { ascending: true });
  if (error) throw error;
  // 「いまのきみ」（insight.ts）と「旅の前のきみ」（baseline.ts）の行は、会話のたとえ話ではないので外す
  return (data as unknown as Talk[]).filter((t) => { const kind = (t.seed as { kind?: string } | null)?.kind; return kind !== "insight" && kind !== "baseline"; });
}

const rowsOf = (talks: Talk[]): TalkRow[] => talks.map((t) => ({ id: t.id, about_memory_id: t.about_memory_id, phase: t.phase, created_at: t.created_at, ended_at: t.ended_at }));

export async function talkStatus(ownerId: string): Promise<Next> {
  const [events, talks] = await Promise.all([loadEvents(ownerId), loadTalkRows(ownerId)]);
  return nextTalk(events, rowsOf(talks));
}

type CarriedRow = {
  id: string; talk_id: string | null; shape: string; question: string; sides: [string, string]; own_words: boolean; pair_order: "same" | "reversed" | null;
  created_at: string; asked_memory_id: string | null; answer: string | null; leaning: Leaning | null; answered_at: string | null;
  memories: { title: string | null } | { title: string | null }[] | null;
  kizuki_talks?: TalkMark | TalkMark[];
};

// 問いの行は、そのたとえ話が「持っていく」で終わったものだけを、持っていった問いとして使う（10/22 Codexの4回目の見直し）。
// 終わる前に残した行（終えるのに失敗した送信の行）や、「今回はいい」で終わったたとえ話の消し残しは、ここで外れる（消す処理が失敗しても、次の旅で聞かない）
type TalkMark = { phase: string; outcome: { question?: string | null; initialLeaning?: Leaning } | null } | null;
const CARRIED_COLUMNS = "id, talk_id, shape, question, sides, own_words, pair_order, created_at, asked_memory_id, answer, leaning, answered_at, memories:asked_memory_id(title), kizuki_talks:talk_id(phase, outcome)";
export const carriedByTalk = <T extends { question: string; kizuki_talks?: TalkMark | TalkMark[] }>(rows: T[]): T[] =>
  rows.filter((r) => {
    const t = one(r.kizuki_talks ?? null);
    return !!t && t.phase === "done" && t.outcome?.question === r.question;
  });

export async function loadCarried(ownerId: string): Promise<CarriedRow[]> {
  const { data, error } = await supabase
    .from("carried_questions")
    .select(CARRIED_COLUMNS)
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return carriedByTalk(data as unknown as CarriedRow[]);
}

export const recordOf = (r: CarriedRow): CarriedRecord => ({
  id: r.id, shape: r.shape, sides: r.sides, pairOrder: r.own_words ? null : r.pair_order, leaning: r.leaning, answeredAt: r.answered_at, eventTitle: one(r.memories)?.title ?? null,
});

const previousOf = (row: CarriedRow | undefined): PreviousQuestion | null =>
  row
    ? { question: row.question, sides: row.sides, leaning: row.answered_at ? row.leaning : null, answeredIn: row.answered_at ? (one(row.memories)?.title ?? "思い出") : null }
    : null;

export type Reaction = "yes" | "partly" | "no";

// 変化の候補への本人の答え（kizuki_reactions）。key → 答え
export async function loadReactions(ownerId: string): Promise<Map<string, Reaction>> {
  const { data, error } = await supabase.from("kizuki_reactions").select("key, reaction").eq("owner_id", ownerId);
  if (error) throw error;
  const result = new Map((data ?? []).map((r) => [r.key as string, r.reaction as Reaction]));
  const { data: talks, error: talkError } = await supabase.from("kizuki_talks").select("id, seed, outcome").eq("owner_id", ownerId);
  if (talkError) throw talkError;
  for (const row of talks ?? []) {
    const reaction = row.outcome?.feedback?.reaction;
    if (row.seed?.kind === "insight" && ["yes", "partly", "no"].includes(reaction)) result.set(`insight:${row.id}`, reaction);
  }
  return result;
}

// 表示だけでは問いを確保しない。振り返りの台本を作るときにだけ確保する。
export async function pendingQuestion(ownerId: string, memoryId?: string) {
  const rows = await loadCarried(ownerId);
  if(memoryId && rows.some(r=>r.asked_memory_id===memoryId&&r.answered_at))return null;
  return (memoryId ? rows.find(r => r.asked_memory_id === memoryId && !r.answered_at) : null)
    ?? [...rows].reverse().find(r => !r.asked_memory_id && !r.answered_at) ?? null;
}

// 変化の候補に、本人の答えをつける。「違う」と答えた候補は外す（材料にもホームにも出さない）
export function changesWithReactions(changes: Change[], reactions: Map<string, Reaction>) {
  return changes
    .map((c) => ({ key: c.key, text: c.text, reaction: reactions.get(c.key) ?? null }))
    .filter((c) => c.reaction !== "no");
}

// これまでの出来事をまとめて見て、気づいていること（記憶ノートと、持っていった問いの答えから見つけた変化の候補）。読めなければ空
export async function loadOverview(ownerId: string, carried: CarriedRow[], events: KizukiEvent[]): Promise<Overview> {
  // 本人の答えを読めなかったら、変化の候補は材料に入れない（「違う」と答えた候補が戻らないように・10/22 Codexの最後の確認①）
  const reactions = await loadReactions(ownerId).catch(() => null);
  const changeItems = reactions ? changesWithReactions(findChanges(carried.map(recordOf)), reactions) : [];
  const found = changeItems.filter(c => c.reaction === "yes").slice(-3).map(c => `${c.text}（本人が「合ってる」と答えた）`);
  const hypothesisNote = await loadHypothesisNote(ownerId);
  const note = boundedNote(hypothesisNote);
  const tendencies = (note?.tendencies ?? [])
    .filter((t): t is { text: string; trips: string[] } => typeof t.text === "string" && Array.isArray(t.trips) && t.trips.every((n) => typeof n === "string"))
    .map((t) => ({ text: t.text, trips: t.trips }));
  const noteChanges = (note?.changes ?? []).filter((c): c is string => typeof c === "string");
  // 記憶ノートの文章は、本の中の言葉・重い話をふくむものを外してから使う（safeOverview・10/22 Codexの2回目の見直し②）
  return { ...safeOverview({ tendencies, noteChanges, found }, events),
    memory: hypothesisNote ? hypothesisContext({ ...hypothesisNote, hypotheses: hypothesisNote.hypotheses.filter(h => h.state === "no" || !h.evidence.some(e => events.find(t => t.id === e.memoryId)?.heavy)) }) : "" };
}

// 新しいたとえ話を始める（さそいの言葉だけ。AIはまだ呼ばない）。話せないときは null。
export async function startTalk(ownerId: string): Promise<Talk | null> {
  const [events, talks, carried] = await Promise.all([loadEvents(ownerId), loadTalkRows(ownerId), loadCarried(ownerId)]);
  const next = nextTalk(events, rowsOf(talks));
  if (next.state === "active") return talks.find((t) => t.id === next.talkId) ?? null;
  if (next.state !== "ready") return null;
  const recent = [...talks].reverse().filter((t) => t.phase === "done");
  const shape = chooseShape(events, recent.map((t) => t.seed.shape));
  const base = {
    shape: shape.key,
    aboutId: next.aboutId,
    previous: previousOf(carried.at(-1)),
    avoid: recent.slice(0, 3).map((t) => t.state.firstLine).filter((l): l is string => !!l),
  };
  const [overview, selfName] = await Promise.all([loadOverview(ownerId, carried, events), getSelfName(ownerId)]);
  const material = materialLines(base, events, overview);
  const book = await relatedBookText(ownerId, next.aboutId);
  if (book && !HEAVY.test(book)) material.push(book);
  // 本人の名前（いちばん最初の設定で聞いた）。ときどき呼んでよい
  if (selfName) material.splice(1, 0, `- 持ち主が教えてくれた名前：「${selfName}」（ときどき、この名前で呼んでよい。毎回は呼ばない）`);
  const seed: Seed = { ...base, material, memoryVersion: 2 };
  const state: TalkState = { invite: events.length === 1 ? "まだ思い出が1つだから、この思い出から始めるね。きみが大切にしたことを、いっしょに見てみよう。話してもいい？" : inviteFor(talks.length), turns: {}, total: 0, heard: [] };
  const now = new Date().toISOString();
  if (next.reuseTalkId) {
    // 「また今度」のあとの、同じ出来事のさそい直し：同じ行を、はじめから使い直す
    const { data, error } = await supabase
      .from("kizuki_talks")
      .update({ seed, phase: "invite", state, messages: [], outcome: null, created_at: now, updated_at: now, ended_at: null })
      .eq("id", next.reuseTalkId)
      .eq("phase", "declined")
      .select(TALK_COLUMNS);
    if (error) throw error;
    return (data?.[0] as unknown as Talk) ?? null;
  }
  const { data, error } = await supabase
    .from("kizuki_talks")
    .insert({ owner_id: ownerId, about_memory_id: next.aboutId, seed, phase: "invite", state, created_at: now, updated_at: now })
    .select(TALK_COLUMNS)
    .single();
  // 同時に2回押された：先に作られた行を返す（同じ出来事のたとえ話は1つだけ・一意の索引）
  if (error?.code === "23505") return (await loadTalkRows(ownerId)).find((t) => t.about_memory_id === next.aboutId) ?? null;
  if (error) throw error;
  return data as unknown as Talk;
}

export async function loadTalk(ownerId: string, talkId: string): Promise<Talk | null> {
  const { data, error } = await supabase.from("kizuki_talks").select(TALK_COLUMNS).eq("id", talkId).eq("owner_id", ownerId).maybeSingle();
  if (error) throw error;
  return (data as unknown as Talk) ?? null;
}

// 読んでから書くまでのあいだに、ほかの返事が書かれていたら書かない（null を返す）。
export async function saveTalk(talk: Talk, patch: Partial<Pick<Talk, "phase" | "state" | "messages" | "outcome" | "ended_at">>): Promise<Talk | null> {
  const { data, error } = await supabase
    .from("kizuki_talks")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", talk.id)
    .eq("updated_at", talk.updated_at)
    .select(TALK_COLUMNS);
  if (error) throw error;
  return (data?.[0] as unknown as Talk) ?? null;
}

// 本人の選んだことを残して、たとえ話を終える。持っていく問いは carried_questions に入れる（次の振り返りでREMORIが聞く）。
// 問いを先に残し、そのあとで「終わった」にする（10/22 Codexの見直し①）。問いの保存が失敗しても、たとえ話は「問いを持っていく」のままなので、送り直せる。
// 同じたとえ話の問いは1つだけ（talk_id が一意）。送り直しで選び直したら、問いも選び直したほうに置きかわる
export async function finishTalk(talk: Talk, choice: "keep" | "rewrite" | "skip", ownQuestion: string | null): Promise<string | null> {
  const offer = talk.state.offer ?? null;
  const question = choice === "keep" ? (offer?.question ?? null) : choice === "rewrite" ? ownQuestion : null;
  if (question && offer) {
    const { error } = await supabase.from("carried_questions").upsert(
      {
        owner_id: talk.owner_id, talk_id: talk.id, shape: talk.seed.shape, question, sides: offer.sides,
        own_words: choice === "rewrite", pair_order: choice === "rewrite" ? null : offer.pairOrder,
      },
      { onConflict: "talk_id" },
    );
    if (error) throw error;
  }
  const saved = await saveTalk(talk, { phase: "done", ended_at: new Date().toISOString(), outcome: { offer, choice, question } });
  if (!saved) return null;
  if (!question) {
    // 「今回はいい」：たとえ話を終えられた1回だけが、前の送り直しで残した問いを消す（終えられなかった送信は、何も消さない）
    const { error } = await supabase.from("carried_questions").delete().eq("talk_id", talk.id).is("asked_memory_id", null);
    if (error) throw error;
  }
  return question ? (choice === "rewrite" ? CLOSINGS.rewrite : CLOSINGS.keep) : CLOSINGS.skip;
}

// 画面に出す会話（続きから開いたとき）。さそい → 本人とREMORIの発言 → 問いのカード → 終わりの言葉
export type TalkItem = { kind: "remori" | "me"; text: string } | { kind: "offer"; question: string; sides: [string, string] };

// 問いを作り直してもらうときに、道具の結果として渡す合図の頭（本人の発言ではないので画面に出さない）
export const REDO_PREFIX = "【作り直し】";
export const CONTINUE_PREFIX = "【続き】";

function messageItems(messages: Anthropic.Beta.BetaMessageParam[]): { kind: "remori" | "me"; text: string }[] {
  const items: { kind: "remori" | "me"; text: string }[] = [];
  let previousOwn: string | null = null;
  let silentStep = false;
  for (const message of messages) {
    const blocks = typeof message.content === "string" ? [{ type: "text" as const, text: message.content }] : message.content;
    if (message.role === "user") {
      // 同じ返事が複数の道具の結果に入っていても1回だけ出す
      const seen = new Set<string>();
      for (const block of blocks) {
        const text = block.type === "text" ? block.text : block.type === "tool_result" && typeof block.content === "string" ? block.content : null;
        if (text && !text.startsWith(REDO_PREFIX) && !text.startsWith(CONTINUE_PREFIX) && !seen.has(text)) {
          // 旧版ではnext_stepだけの返事のあと、同じ発言をtool_resultとして再度受けていた。
          // この形に限って表示をまとめる。本人の記録と、返事をはさんだ同じ言葉は変えない。
          if (silentStep && block.type === "tool_result" && text === previousOwn) { seen.add(text); continue; }
          items.push({ kind: "me", text });
          previousOwn = text;
          seen.add(text);
        }
      }
      silentStep = false;
      continue;
    }
    const text = blocks.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
    if (text) items.push({ kind: "remori", text });
    silentStep = !text && blocks.some(b => b.type === "tool_use" && b.name === "next_step");
    if (text) previousOwn = null;
  }
  return items;
}

export function talkItems(talk: Talk, tripCount?: number): TalkItem[] {
  // 旧版で始めた会話も、開いたときに対象範囲が分かるようにする。記録した誘い文は変えない。
  const invite = tripCount === undefined ? talk.state.invite : tripCount === 1 ? "まだ思い出が1つだから、この思い出から始めるね。きみが大切にしたことを、いっしょに見てみよう。話してもいい？" : inviteFor(0);
  const items: TalkItem[] = [{ kind: "remori", text: invite }, ...messageItems(talk.messages)];
  if (talk.state.offer) items.push({ kind: "offer", question: talk.state.offer.question, sides: talk.state.offer.sides });
  if (talk.phase === "declined") items.push({ kind: "remori", text: CLOSINGS.declined });
  if (talk.phase === "done" && talk.outcome) {
    const { choice, question, offer } = talk.outcome;
    items.push({ kind: "remori", text: !offer ? CLOSINGS.noOffer : question ? (choice === "rewrite" ? CLOSINGS.rewrite : CLOSINGS.keep) : CLOSINGS.skip });
  }
  return items;
}

// 本人の発言と、REMORIの発言（問いの言葉が会話に出た言葉か確かめるため）
export function talkLines(messages: Anthropic.Beta.BetaMessageParam[]): { own: string[]; remori: string[] } {
  const items = messageItems(messages);
  return { own: items.filter((i) => i.kind === "me").map((i) => i.text), remori: items.filter((i) => i.kind === "remori").map((i) => i.text) };
}

// ---------- 次の振り返りで聞く（cooking/session-plan.ts と memory-note.ts から使う） ----------

export type CarryForPlan = { id: string; question: string; sides: [string, string] };

// まだどの振り返りでも聞いていない、いちばん新しい問いを、この旅の振り返りで聞くものとして取る（同時に2つの旅で取らない）。
// 同じ旅の台本を作り直すときは、同じ問いをもう一度返す。
export async function claimCarriedQuestion(ownerId: string, memoryId: string): Promise<CarryForPlan | null> {
  const pick = (r: { id: string; question: string; sides: [string, string] }): CarryForPlan => ({ id: r.id, question: r.question, sides: r.sides });
  type Row = { id: string; question: string; sides: [string, string]; kizuki_talks?: TalkMark | TalkMark[] };
  const mine = await supabase.from("carried_questions").select("id, question, sides, kizuki_talks:talk_id(phase, outcome)").eq("owner_id", ownerId).eq("asked_memory_id", memoryId);
  if (mine.error) throw mine.error;
  const mineRow = carriedByTalk((mine.data ?? []) as unknown as Row[])[0];
  if (mineRow) return pick(mineRow);
  // 「持っていく」で終わったたとえ話の問いのうち、まだどの振り返りでも聞いていない、いちばん新しいもの。
  // 件数で区切らずに全部読んでから外す（使わない行がいくつたまっても、正しい問いを見落とさない・10/22 Codexの5回目の見直し）。行はたとえ話1回につき1つまでなので多くならない
  const open = await supabase
    .from("carried_questions")
    .select("id, question, sides, kizuki_talks:talk_id(phase, outcome)")
    .eq("owner_id", ownerId)
    .is("asked_memory_id", null)
    .order("created_at", { ascending: false });
  if (open.error) throw open.error;
  const found = carriedByTalk((open.data ?? []) as unknown as Row[])[0];
  const row = found ? pick(found) : undefined;
  if (!row) return null;
  const { data, error } = await supabase.from("carried_questions").update({ asked_memory_id: memoryId }).eq("id", row.id).is("asked_memory_id", null).select("id");
  if (error) throw error;
  return data.length ? row : null;
}

// 振り返りが終わったあと、本人の答え（本人の発言そのままの一文）と、どちら寄りかを残す。答えがあるときだけ呼ぶ。
// 最初に残した答えを守る（記録カードの作り直しで、もう一度呼ばれても上書きしない・10/22 Codexの最後の確認②）
export async function saveCarriedAnswer(questionId: string, memoryId: string, answer: string, leaning: Leaning) {
  const { error } = await supabase
    .from("carried_questions")
    .update({ answer, leaning, answered_at: new Date().toISOString() })
    .eq("id", questionId)
    .eq("asked_memory_id", memoryId)
    .is("answered_at", null);
  if (error) throw error;
}

// その旅の振り返りで答えなかった（聞く所まで進まなかった・答えが本人の言葉で残らなかった）問いは、「答えた」にしない。
// 次の旅の振り返りで、もう一度聞けるように戻す（10/22 Codexの通しの確認②）
export async function releaseCarriedQuestion(questionId: string, memoryId: string) {
  const { error } = await supabase
    .from("carried_questions")
    .update({ asked_memory_id: null })
    .eq("id", questionId)
    .eq("asked_memory_id", memoryId)
    .is("answered_at", null);
  if (error) throw error;
}

// ホーム（REMORIの底）に渡すものは self.ts の kizukiHome（呼び名・変化の確かめもふくめる）
