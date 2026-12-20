import { trustedMaterials, type MaterialBook } from "./material-book";
import { sentenceEvidenceProblems, displaySentences, isQuestionSentence, isRemoriIntention } from "./dialogue-audit";
import { toolReplyTexts } from "./reply-check";

type Reply = { content: { type: string; text?: string; name?: string; input?: unknown }[] };
const normalize = (text: string) => text.normalize("NFKC").replace(/[\s「」『』、。！？!?]/gu, "");
const strings = (value: unknown): string[] => typeof value === "string" ? [value]
  : Array.isArray(value) ? value.flatMap(strings)
  : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];
const relations = /兄弟|姉妹|親子|恋人|夫婦|カップル|父親|母親|お父さん|お母さん|彼氏|彼女/gu;
const feelings = [/うれし|嬉し/u, /寂し|さみし/u, /帰りたくな/u, /ほっと/u, /安心/u, /楽しか/u];
export const hasInsightEvidence = (book: MaterialBook) => trustedMaterials(book).some(item => item.source === "owner"
  && normalize(item.text.replace(/\[\[[^\]]+\]\]/gu, "")).length >= 2);

// 人が原文と比べるための参考メモ。語の一致による誤検知を含み、正誤の判定ではない。
// chatの表示・再生成・エラー判定へは接続しない。全表示文の監査と本人の確認を省略しない。
export function materialReplyReviewNotes(reply: Reply, book: MaterialBook, confirmedPastWords: string[] = []): string[] {
  const certain = trustedMaterials(book);
  const known = normalize(certain.map(item => item.text).join("\n"));
  const owner = certain.filter(item => item.source === "owner");
  const ownerText = owner.map(item => item.text).join("\n");
  const relationships = certain.filter(item => item.source !== "reading").map(item => item.text).join("\n");
  let shown = reply.content.flatMap(block => block.type === "text" ? [block.text ?? ""] : block.type === "tool_use" ? toolReplyTexts(block.name, block.input) : []).join("\n");
  // 前の素材帳・見返し回答から渡された原文は、丸ごと引用するときだけ認める。
  // その言葉の気持ちや関係を、今回の本人へ勝手に移す文は引き続き退ける。
  for (const past of confirmedPastWords.filter(text => text.length >= 2 && text.length <= 1000)) {
    shown = shown.replaceAll(`「${past}」`, "（前に本人が確かめた原文）").replaceAll(JSON.stringify(past), "（前に本人が確かめた原文）");
  }
  const output = normalize(shown);
  const problems: string[] = sentenceEvidenceProblems(reply, book, confirmedPastWords);
  for (const item of book.items.filter(item => !item.sure && !item.retired && !item.supersededBy)) {
    const text = normalize(item.text);
    if (text.length >= 3 && output.includes(text) && !known.includes(text)) problems.push("未確認の読み取りを言葉にしている");
  }
  for (const relation of shown.match(relations) ?? []) {
    if (!relationships.includes(relation)) problems.push("本人が教えていない人の関係を使っている");
  }
  for (const sentence of displaySentences(shown)) {
    // 「選んでくれたらうれしい」はREMORIの希望。「きみは嬉しかった」は本人の事実。
    // 質問や希望を、感情語があるというだけで拒否しない。
    if (isQuestionSentence(sentence) || isRemoriIntention(sentence)) continue;
    for (const feeling of feelings) if (feeling.test(sentence) && !feeling.test(ownerText)) problems.push("本人が言っていない気持ちを足している");
  }
  if (/誰にでも|人はみんな|かけがえのない時間|大切な時間だった/u.test(shown)
      && !ownerText.includes(shown)) problems.push("材料のない一般論で返している");
  for (const block of reply.content) {
    if (block.type !== "tool_use" || block.name !== "propose_insight") continue;
    const evidence = strings(block.input).join("\n");
    const input = block.input && typeof block.input === "object" ? block.input as Record<string, unknown> : {};
    const quoted = [...[...evidence.matchAll(/「([^」]+)」/gu)].map(match => normalize(match[1])), ...strings(input.evidence).map(normalize)];
    if (!owner.length || !quoted.some(quote => quote.length >= 2 && owner.some(item => normalize(item.text).includes(quote)))) {
      problems.push("自己理解の仮説に本人の言葉の根拠がない");
    }
  }
  return [...new Set(problems)];
}
