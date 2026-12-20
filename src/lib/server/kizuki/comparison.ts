import type { Leaning } from "./shapes";

export type AnswerComparison = {
  key: string;
  question: string;
  before: { title: string; answer: string };
  after: { title: string; answer: string };
  state: "changed" | "same" | "unclear";
  reaction: "yes" | "partly" | "no" | null;
};

export function leaningLabel(leaning: Leaning | null | undefined, sides: [string, string]): string {
  return leaning === "a" ? sides[0] : leaning === "b" ? sides[1] : leaning === "both" ? "どっちも" : leaning === "neither" ? "どちらでもない" : "まだわからない";
}

// 本の中の答えの原文は返さない。本人が持っていった問いの選択肢だけを並べる。
export function compareAnswer(input: { id: string; question: string; sides: [string, string]; before: Leaning; after: Leaning; eventTitle: string; reaction?: AnswerComparison["reaction"] }): AnswerComparison {
  return {
    key: `answer:${input.id}`, question: input.question,
    before: { title: "持っていくとき", answer: leaningLabel(input.before, input.sides) },
    after: { title: input.eventTitle, answer: leaningLabel(input.after, input.sides) },
    state: input.before === "unclear" || input.after === "unclear" ? "unclear" : input.before === input.after ? "same" : "changed",
    reaction: input.reaction ?? null,
  };
}
