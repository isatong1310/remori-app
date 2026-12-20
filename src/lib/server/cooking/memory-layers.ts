import type { TripCard, OwnerNote } from "./memory-note";
import { z } from "zod";

// 保存済みの古い値にも、AIへ渡す直前に同じ上限をかける。元の記録は書き換えない。
export const MEMORY_LIMITS = { card: 2400, note: 1800, book: 1200, mentioned: 1, session: 2400 } as const;
export const shortText = (value: unknown, max: number) => typeof value === "string" ? value.slice(0, max) : "";
const whole = (value: unknown, max: number) => typeof value === "string" && value.length <= max ? value : "";

export function safeCard(card: TripCard): TripCard {
  const self = card.confirmed_self;
  const rejected = self && self.reaction !== "yes" ? [self.label, self.sentence].filter(Boolean) : [];
  // 旧カードの場面欄にも否定された仮説が混ざっていたら、その項目は使わない。
  const scene = (value: unknown, max: number) => typeof value === "string" && rejected.some(s => value.includes(s)) ? "" : shortText(value, max);
  return {
    summary: scene(card.summary, 400), best_moment: scene(card.best_moment, 200),
    happening: scene(card.happening, 200), expectation_gap: scene(card.expectation_gap, 200),
    companions_side: scene(card.companions_side, 200), keep_reason: scene(card.keep_reason, 240),
    notable: (card.notable ?? []).slice(0, 3).map(s => scene(s, 160)).filter(Boolean),
    // 引用・本人が確かめた文は、否定を途中で切らない。長すぎたらその項目は使わない。
    quotes: (card.quotes ?? []).map(s => whole(s, 240)).filter(Boolean).slice(0, 3),
    mood: { word: shortText(card.mood?.word, 40), temperature: card.mood?.temperature ?? null },
    axes: card.axes, effective_question: shortText(card.effective_question, 40), answer_style: card.answer_style,
    confirmed_self: self ? {
      label: self.reaction === "yes" ? whole(self.label, 80) : "",
      sentence: self.reaction === "yes" ? whole(self.sentence, 300) : "",
      reaction: self.reaction, own_words: whole(self.own_words, 300),
    } : null,
  };
}

export function cardText(card: TripCard): string {
  const c = safeCard(card);
  const self = c.confirmed_self;
  const lines = [
    `どんな思い出：${c.summary}`, `いちばんの瞬間：${c.best_moment}`, `予定外のできごと：${c.happening}`,
    `想像と実際：${c.expectation_gap}`, `一緒にいた人：${c.companions_side}`, `残したい理由：${c.keep_reason}`,
    ...c.notable.map(s => `場面：${s}`), ...c.quotes.map(s => `本人のことば：「${s}」`),
  ];
  if (self?.reaction === "yes") lines.push(`本人が合ってると確かめた姿：${self.label}（${self.sentence}）`);
  if (self?.own_words) lines.push(`本人の言葉：${self.own_words}`);
  // 行単位で収め、引用・訂正の途中を切らない。
  return fitLines(lines, MEMORY_LIMITS.card).join("\n");
}

export function fitLines(lines: string[], max: number): string[] {
  let used = 0;
  return lines.filter(line => {
    if (used + line.length + 1 > max) return false;
    used += line.length + 1;
    return true;
  });
}

// v2は「本人が同じ姿を2つ以上の旅で確認した」ノート。旧AI推測は会話へ戻さない。
export function boundedNote(value: unknown): OwnerNote {
  const note = readHypothesisNote(value);
  if (note) {
    const confirmed = note.hypotheses.filter(h => h.state === "yes" || h.state === "partly").slice(-6);
    return { tendencies: confirmed.filter(h => h.kind === "tendency").map(h => ({ text: hypothesisWords(h), trips: h.evidence.map(e => e.title) })),
      changes: confirmed.filter(h => h.kind !== "tendency").map(hypothesisWords) };
  }
  const raw = value as (OwnerNote & { version?: number }) | null;
  if (raw?.version !== 2 || !Array.isArray(raw.tendencies)) return { tendencies: [], changes: [] };
  const tendencies = raw.tendencies.slice(0, 6).flatMap(t => {
    const text = whole(t?.text, 180);
    const trips = Array.isArray(t?.trips) ? t.trips.map(s => whole(s, 60)).filter(Boolean).slice(0, 2) : [];
    return text && trips.length === 2 ? [{ text, trips }] : [];
  });
  return { tendencies, changes: [] };
}

export function noteText(value: unknown): string {
  const note = readHypothesisNote(value);
  if (note) return hypothesisContext(note);
  return fitLines(boundedNote(value).tendencies.map(t => `- ${t.text}（${t.trips.join("、")}）`), MEMORY_LIMITS.note).join("\n");
}

// AIの提案には状態を含めない。本人の回答だけがstateとownWordsを変更する。
const Evidence = z.object({ memoryId: z.string().min(1).max(80), quote: z.string().min(1).max(240) });
export const HypothesisDraft = z.object({
  text: z.string().trim().min(1).max(180),
  kind: z.enum(["tendency", "absence", "opposite"]),
  continues: z.string().nullable().describe("同じ傾向の続きなら既存ID。言い方の違う同じ傾向もここにまとめる"),
  parentId: z.string().nullable().describe("変化の仮説なら、比較元の傾向のID"),
  evidence: z.array(Evidence).min(1).max(2),
});
export const HypothesisDrafts = z.object({ hypotheses: z.array(HypothesisDraft).max(2) });
const StoredEvidence = Evidence.extend({ title: z.string().max(60), date: z.string().nullable() });
const StoredHypothesis = HypothesisDraft.omit({ continues: true }).extend({
  id: z.string().min(1).max(80), state: z.enum(["unconfirmed", "yes", "partly", "no"]),
  ownWords: z.string().max(300), evidence: z.array(StoredEvidence).min(1).max(2),
  firstTripId: z.string(), lastTripId: z.string(),
});
const HypothesisNoteSchema = z.object({
  version: z.literal(3), revision: z.string(), sourceVersion: z.string(),
  hypotheses: z.array(StoredHypothesis),
});
export type MemoryHypothesis = z.infer<typeof StoredHypothesis>;
export type HypothesisNote = z.infer<typeof HypothesisNoteSchema>;
export type HypothesisTrip = { id: string; title: string; date: string | null; updatedAt: string; card: TripCard };
export const readHypothesisNote = (value: unknown): HypothesisNote | null => {
  const parsed = HypothesisNoteSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
};
export const hypothesisWords = (h: MemoryHypothesis) => h.state === "partly" ? h.ownWords : h.text;
export const hypothesisFingerprint = (text: string) => text.normalize("NFKC").replace(/[\s。、,.!?！？「」『』]/gu, "");

// 存在・所有者は呼び出し側の所有者限定カード取得で、引用はカードの本人の言葉と完全一致で確認する。
export function evidenceFor(raw: z.infer<typeof Evidence>, trips: HypothesisTrip[]) {
  const trip = trips.find(t => t.id === raw.memoryId);
  if (!trip) return null;
  const card = safeCard(trip.card);
  if (![...card.quotes, card.confirmed_self?.own_words].includes(raw.quote)) return null;
  return { ...raw, title: shortText(trip.title, 60), date: trip.date };
}

export function validHypotheses(note: HypothesisNote, trips: HypothesisTrip[]): HypothesisNote {
  return { ...note, hypotheses: note.hypotheses.filter(h =>
    // 否定履歴は材料の削除・訂正後も再提案の防止に残す。本人には出さない。
    h.state === "no" || (h.evidence.every(e => evidenceFor(e, trips)) &&
      h.evidence.some(e => e.memoryId === h.firstTripId) && h.evidence.some(e => e.memoryId === h.lastTripId))) };
}

export function selectedHypotheses(note: HypothesisNote): MemoryHypothesis[] {
  const newest = [...note.hypotheses].reverse();
  // 記憶ノートは6項目まで。未確認は最大2つ、否定履歴にも専用の枠を残す。
  return [
    ...newest.filter(h => h.state === "no").slice(0, 2),
    ...newest.filter(h => h.state === "unconfirmed").slice(0, 2),
    ...newest.filter(h => h.state === "yes" || h.state === "partly").slice(0, 2),
  ];
}

export function hypothesisContext(note: HypothesisNote, includeQuotes = false): string {
  const lines = ["記憶ノート：未確認は『〜なのかも』と1つか2つだけ聞く。本人の返事を推測して確定しない。否定したものは言い換えても繰り返さない。"];
  for (const h of selectedHypotheses(note)) {
    const state = h.state === "no" ? "本人が違うと言ったこと・再提示禁止" : h.state === "yes" ? "本人が合ってると答えた" : h.state === "partly" ? "本人の言い直し" : "まだ確かめていない";
    lines.push(`[${h.id}] ${state}：${hypothesisWords(h)}（最初=${h.firstTripId}／最後=${h.lastTripId}／${h.evidence.map(e => `${e.title}・${e.date ?? "日付なし"}`).join("→")}）`);
    if (includeQuotes && h.state !== "no") for (const e of h.evidence) lines.push(`根拠 ${e.memoryId} ${e.date ?? "日付なし"}「${e.quote}」`);
  }
  return fitLines(lines, MEMORY_LIMITS.note).join("\n");
}

// 根拠のない提案は丸ごと捨てる。AIが状態・最初／最後・本人の訂正を書いても採用しない。
export function acceptHypotheses(note: HypothesisNote, raw: unknown, available: HypothesisTrip[], all: HypothesisTrip[], idFor: (text: string) => string): HypothesisNote {
  const parsed = HypothesisDrafts.safeParse(raw);
  if (!parsed.success) return note;
  const hypotheses = [...note.hypotheses];
  for (const draft of parsed.data.hypotheses) {
    if (!/のかも[。！!]?$/u.test(draft.text)) continue;
    // 既存の「いまのきみ」と同じく、診断・性格の型・助言は仮説にも使わない。
    if (/タイプ|診断|性格は|病|障害|べき|正し|間違|しなさい|ダメ|だめ/u.test(draft.text)) continue;
    if (hypotheses.some(h => h.state === "no" && hypothesisFingerprint(h.text) === hypothesisFingerprint(draft.text))) continue;
    const evidence = draft.evidence.map(e => evidenceFor(e, available));
    if (evidence.some(e => !e)) continue;
    const parent = hypotheses.find(h => h.id === draft.parentId && h.state !== "no" && h.kind === "tendency");
    const existing = draft.continues ? hypotheses.find(h => h.id === draft.continues)
      : hypotheses.find(h => hypothesisFingerprint(h.text) === hypothesisFingerprint(draft.text));
    if (draft.continues && (!existing || existing.state === "no" || existing.kind !== draft.kind)) continue;
    if (draft.kind !== "tendency") {
      if (!parent || draft.continues) continue;
      const last = all.find(t => t.id === parent.lastTripId);
      const later = all.filter(t => t.date && last?.date && t.date > last.date);
      if (!last?.date || !evidence.some(e => e?.date && e.date > last.date!)) continue;
      if (draft.kind === "absence" && later.length < 3) continue;
      evidence.push(...parent.evidence.map(e => evidenceFor(e, all)));
      if (evidence.some(e => !e)) continue;
      if (hypotheses.some(h => h.parentId === parent.id && h.kind === draft.kind)) continue;
    }
    if (existing?.state === "no") continue;
    const combined = [...(existing?.evidence ?? []), ...evidence.filter(e => !!e)];
    const unique = [...new Map(combined.map(e => [e.memoryId, e])).values()]
      .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.memoryId.localeCompare(b.memoryId));
    const ends = unique.length > 1 ? [unique[0], unique.at(-1)!] : unique;
    if (existing) {
      // 確認済みの文章・否定・本人の言い直しはAIが変更できない。同じ傾向の根拠だけを更新する。
      hypotheses[hypotheses.indexOf(existing)] = { ...existing, evidence: ends, firstTripId: ends[0].memoryId, lastTripId: ends.at(-1)!.memoryId };
    } else {
      hypotheses.push({ id: idFor(draft.text), text: draft.text, kind: draft.kind, parentId: draft.kind === "tendency" ? null : parent!.id,
        state: "unconfirmed", ownWords: "", evidence: ends, firstTripId: ends[0].memoryId, lastTripId: ends.at(-1)!.memoryId });
    }
  }
  return { ...note, hypotheses };
}

export function answerHypothesis(note: HypothesisNote, id: string, reaction: "yes" | "partly" | "no", words: string): HypothesisNote | null {
  const h = note.hypotheses.find(h => h.id === id && h.state === "unconfirmed");
  const ownWords = words.trim();
  if (!h || !["yes", "partly", "no"].includes(reaction) || ownWords.length > 300 || (reaction === "partly" && !ownWords)) return null;
  return { ...note, hypotheses: note.hypotheses.map(item => item.id === id ? { ...item, state: reaction, ownWords } : item) };
}
