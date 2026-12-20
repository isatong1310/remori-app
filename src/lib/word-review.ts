// recipes.plan の中だけで持つ。本文は品質の集計には渡さない。
export type SpeechReview = { id: string; mediaId: string; from: number; to: number; text: string; confirmed: boolean };
export type SpeechEdit = Pick<SpeechReview, "id" | "text" | "confirmed">;
export type WordReview = {
  version: 1;
  state: "pending" | "confirmed";
  quote: string;
  keep_quote: string;
  original: { quote: string; keep_quote: string };
  candidates: string[];
  edited: boolean;
  speech?: SpeechReview[];
};

export function createWordReview(quote: string, keep_quote: string, candidates: string[], speech: SpeechReview[] = []): WordReview {
  return { version: 1, state: "pending", quote, keep_quote, original: { quote, keep_quote },
    candidates: [...new Set(candidates)].filter((s) => s !== quote && s !== keep_quote).slice(0, 2), edited: false,
    ...(speech.length ? { speech: speech.slice(0, 3) } : {}) };
}

export function wordReviewOf(plan: unknown): WordReview | null {
  if (!plan || typeof plan !== "object" || !("word_review" in plan)) return null;
  const review = plan.word_review as WordReview | undefined;
  return review?.version === 1 && ["pending", "confirmed"].includes(review.state)
    && typeof review.quote === "string" && typeof review.keep_quote === "string"
    && typeof review.original?.quote === "string" && typeof review.original?.keep_quote === "string"
    && Array.isArray(review.candidates) && review.candidates.every((s) => typeof s === "string") ? review : null;
}

export function editWordReview(review: WordReview, words: { quote: string; keep_quote: string; speech?: SpeechEdit[] }, confirm: boolean): WordReview {
  // 区間と素材IDは保存済みのものだけ。古いアプリからの省略では消さない。
  const speech = review.speech?.map((item) => {
    const edit = words.speech?.find((s) => s.id === item.id);
    return edit ? { ...item, text: edit.text.trim(), confirmed: edit.confirmed && !!edit.text.trim() } : item;
  });
  return { ...review, quote: words.quote, keep_quote: words.keep_quote, ...(speech ? { speech } : {}), state: confirm ? "confirmed" : "pending",
    edited: words.quote !== review.original.quote || words.keep_quote !== review.original.keep_quote || !!speech?.some((s) => s.confirmed) };
}
