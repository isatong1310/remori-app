import { trustedMaterials, type MaterialBook, type MaterialItem } from "./material-book";
import { questionByKey, questionPurpose } from "./question-map";

type Reply = { content: { type: string; text?: string; name?: string; input?: unknown }[] };
const normal = (text: string) => text.normalize("NFKC").replace(/[\s、。！？!?]/gu, "");
const clean = (text: string) => text.replace(/\[\[[^\]]*\]\]/gu, "").trim();
const quotes = (text: string) => [...text.matchAll(/「([^」]+)」/gu)].map(match => match[1]);
const interfaceWords = new Set(["合ってる", "ちょっと違う", "違う", "うまく言えない", "分からない", "スキップ"]);

// 案内・REMORI自身の意志を本人の体験にしない。文の許可一覧ではなく主語と時制を見る。
export const isRemoriIntention = (text: string) => !/(?:きみ|あなた|君)(?:は|が|も)/u.test(text)
  && (/(?:ぼく|僕)(?:は|が|も)/u.test(text) || /(?:くれたら|くれると|もらえたら|もらえると|聞けたら|話せたら)/u.test(text));

// 引用内の句点では切らない。C2の人による一文ずつの確認にも、表示前の検査にも同じ分割を使う。
export function displaySentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  let depth = 0;
  const value = clean(text);
  for (let index = 0; index < value.length; index++) {
    if (value[index] === "「") depth++;
    if (value[index] === "」") depth = Math.max(0, depth - 1);
    if (!depth && /[。！？!?\n]/u.test(value[index])) {
      const sentence = value.slice(start, index + 1).trim();
      if (sentence) out.push(sentence);
      start = index + 1;
    }
  }
  if (value.slice(start).trim()) out.push(value.slice(start).trim());
  return out;
}

export const isQuestionSentence = (text: string) => /[？?]|(?:教えて|聞かせて|選んで|見せて|どれかな|どうかな|あるかな)[。！!]?$/u.test(text.replace(/「[^」]+」/gu, ""));

function evidenceFor(quote: string, sources: MaterialItem[]): MaterialItem[] {
  const target = normal(quote);
  if (target.length < 2) return [];
  return sources.filter(item => {
    const source = normal(clean(item.text));
    const at = source.indexOf(target);
    if (at < 0) return false;
    // 引用直後の否定・伝聞・比較を落として、逆の意味にしない。
    const after = source.slice(at + target.length, at + target.length + 20);
    return !/^(?:わけ(?:で|じゃ|では)な|とは(?:思|言)わな|とは限ら|じゃな|ではな|どころか|って(?:言|聞)|と(?:言|聞))/u.test(after);
  });
}

export type SentenceAudit = {
  field: string;
  sentence: string;
  kind: "question" | "hypothesis" | "words";
  evidence: { quote: string; materialIds: string[]; sources: string[] }[];
  issues: string[];
  reviewNotes: string[];
  blocking: false;
  // 原文との一致は意味全体の証明ではない。合格という名前の値は返さない。
  semanticReview: "要確認";
};

export function sentenceAudit(reply: Reply, book: MaterialBook, pastWords: string[] = []): SentenceAudit[] {
  const current = trustedMaterials(book);
  const past: MaterialItem[] = pastWords.map((text, index) => ({ id: `past:${index}`, kind: "words", source: "owner", sure: true, text, uses: { video: [], self: [] } }));
  const fields: { field: string; text: string; hypothesis: boolean; supportingQuote?: string }[] = [];
  reply.content.forEach((block, index) => {
    if (block.type === "text") fields.push({ field: `text:${index}`, text: block.text ?? "", hypothesis: false });
    if (block.type !== "tool_use" || !block.input || typeof block.input !== "object") return;
    const input = block.input as Record<string, unknown>;
    const supporting = input.evidence && typeof input.evidence === "object" ? input.evidence as Record<string, unknown> : {};
    const keys = block.name === "propose_insight" ? ["label", "sentence", "inner"] : block.name === "finish_cooking" ? ["closing", "insight_label", "insight_sentence", "quote", "keep_quote"] : [];
    for (const key of keys) if (typeof input[key] === "string" && input[key]) fields.push({ field: `${block.name}.${key}`, text: input[key] as string, hypothesis: block.name === "propose_insight" && key !== "label", ...(typeof supporting[key] === "string" ? { supportingQuote: supporting[key] as string } : {}) });
  });
  return fields.flatMap(({ field, text, hypothesis, supportingQuote }) => displaySentences(text).map(sentence => {
    const question = isQuestionSentence(sentence);
    const sourcePool = hypothesis ? current.filter(item => item.source === "owner") : [...current, ...past];
    const evidence = [...new Set([...quotes(sentence), ...(hypothesis && supportingQuote ? [supportingQuote] : [])])].map(quote => {
      const found = evidenceFor(quote, sourcePool);
      return { quote, materialIds: found.map(item => item.id), sources: found.map(item => item.source) };
    });
    const issues: string[] = [];
    const reviewNotes: string[] = [];
    for (const item of evidence) if (!item.materialIds.length && !interfaceWords.has(item.quote)) issues.push("引用の原文がない、または否定・伝聞を切り落としている");
    if (hypothesis && !evidence.some(item => item.materialIds.length)) issues.push("この仮説の一文に本人の原文がない");
    // 言葉の意味の判定を、固定の相づちとの一致で代用しない。
    // 引用なしの受け止め・案内も全文を人が監査し、機械検査を通っただけで合格にしない。
    if (!evidence.length) reviewNotes.push("引用のない文。案内・REMORIの意志・本人への事実の帰属を区別して確認する");
    if (hypothesis) reviewNotes.push("原文が存在しても仮説全体を支えるとは限らない。意味の広げすぎを確認する");
    // 「自分で」「大事に」を場所と誤認する語尾検査を廃止。原文と表示文を並べて人が確認する。
    reviewNotes.push("場所・気持ち・関係・時刻を原文より広げていないか確認する。語尾や語の一致で正誤を決めない");
    return { field, sentence, kind: hypothesis ? "hypothesis" as const : question ? "question" as const : "words" as const, evidence, issues: [...new Set(issues)], reviewNotes, blocking: false as const, semanticReview: "要確認" as const };
  }));
}

// 実際に出た問いだけを、役割と次の使い先へ結ぶ。印だけで意味が正しいとは判定しない。
export function questionAudit(reply: Reply) {
  // 本番の保存履歴では、画面の本文と内部の印は別のtextブロックになる。
  const text = reply.content.filter(block => block.type === "text").map(block => block.text ?? "").join("\n");
  return [...text.matchAll(/\[\[question:([a-z_]+)\]\]/gu)].map(match => {
    const mapped = questionByKey(match[1]);
    return { key: match[1], shown: clean(text), purpose: mapped ? questionPurpose(mapped) : null, needsHumanReview: true };
  });
}

export const sentenceEvidenceProblems = (reply: Reply, book: MaterialBook, pastWords: string[] = []) =>
  [...new Set(sentenceAudit(reply, book, pastWords).flatMap(row => row.issues))];
