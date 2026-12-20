import type { SpeechReview, WordReview } from "@/lib/word-review";
import { addMaterial, type MaterialBook } from "./material-book";

// あやしい聞き取りを候補の文として見せず、音の区間だけ本人へ返す。
export function speechToReview(book: MaterialBook | null): SpeechReview[] {
  return (book?.items ?? []).filter((item) => item.kind === "sound" && !item.sure && !item.retired && !item.supersededBy
    && item.mediaId && item.from !== undefined && item.to !== undefined).slice(0, 3)
    .map((item) => ({ id: item.id, mediaId: item.mediaId!, from: item.from!, to: item.to!, text: "", confirmed: false }));
}

export function reviewedMaterials(book: MaterialBook, review: WordReview): MaterialBook {
  if (review.state !== "confirmed") return book;
  // Storage 保存後に構成保存が失敗しても、次の確認は最新の本人入力で再実行できる。
  let next = { ...book, items: book.items.filter((item) => !["review:words", "review:keep"].includes(item.id)) };
  for (const [kind, text] of [["words", review.quote], ["keep", review.keep_quote]] as const) {
    if (text.trim()) next = addMaterial(next, { id: `review:${kind}`, kind, text, source: "owner", sure: true,
      uses: { video: [kind === "keep" ? "ending" : "quote"], self: ["valued"] } });
  }
  for (const speech of review.speech ?? []) {
    const original = next.items.find((item) => item.id === speech.id && item.kind === "sound" && !item.retired);
    if (!original) continue;
    const id = `${original.id}:confirmed`;
    next = { ...next, items: next.items.filter((item) => item.id !== id).map((item) => item.id === original.id ? { ...item, supersededBy: undefined } : item) };
    if (!speech.confirmed || !speech.text.trim()) continue;
    next = addMaterial(next, { ...original, supersededBy: undefined, id, source: "owner", sure: true, text: speech.text.trim(), confirms: original.id });
    if (next.items.some((item) => item.id === id)) next = { ...next, items: next.items.map((item) => item.id === original.id ? { ...item, supersededBy: id } : item) };
  }
  return next;
}
