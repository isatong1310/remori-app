// 本人に返す文章と道具の表示値を検査する。内部のキー名・thinkingは検査対象外。
// use/should等の普通の英文だけでは作業メモと決めない。看板や本人の言葉の引用にも現れる。
const INTERNAL = /\b(?:keep[_ ]reason|system prompt|internal instruction|tool call|tool_(?:call|use|result)|function_calls|finish_cooking|propose_insight)\b|<\/?(?:thinking|analysis|invoke|function_calls|tool_call|tool_use)\b/iu;
// 下書きの見出し、または応答を組み立てる明示的な指示。一般の英語の依頼・回想は対象外。
const WORK_NOTE = /^\s*(?:(?:draft|analysis|reasoning|scratchpad|internal (?:note|instruction)s?)\s*:|(?:need|must|should|return|output)\b[^\n]{0,120}\b(?:final (?:response|answer)|output format)\b)/imu;
// 生応答で漏れた、日本語UI向けの未処理の選択操作だけを残す。英単語の有無では止めない。
// 独立した命令行に限り、かぎ括弧・英語引用（改行を含む）・回想・Please等の依頼は通す。
const OPERATION_LINE = /^[\t ]*(?:choose|pick)[\t ]+(?:(?:a|an|the|one|another|next|different)[\t ]+){0,2}(?:photo|image|question)s?(?:[\t ]+(?:now|next|to (?:show|ask|use)))?[.!]?[\t ]*\r?$/imu;
const QUOTED = /「[^」]*」|『[^』]*』|"[^"]*"|'[^']*'|“[^”]*”|‘[^’]*’/gu;
// 第4回の生応答に出た下書きの囲み・返値の断片・候補配列も、表示用の文として通さない。
const DRAFT = /%%%|^\s*(?:ret(?:urn)?|m)\s*$/imu;
const ARRAY_DRAFT = /^\s*\[\s*['"][\s\S]*['"]\s*,\s*['"][\s\S]*['"]\s*\]\s*$/u;
export const hasInternalInstruction = (text: string) => INTERNAL.test(text) || WORK_NOTE.test(text) || DRAFT.test(text) || ARRAY_DRAFT.test(text)
  || OPERATION_LINE.test(text.replace(QUOTED, "（引用）"));
// 仮文字だけの返事を通さない。短くても意味のある「うん」「海」などは残す。
export const isPlaceholderText = (text: string) => {
  const value = text.normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/gu, "").trim();
  return !value || /^(?:x+|[.。…⋯・·_—!?！？\s-]+)$/iu.test(value);
};
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  return value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];
}
export function toolReplyTexts(name: string | undefined, input: unknown): string[] {
  // 仮説カードへ送る3項目だけ。非表示のevidenceはdialogue-auditで本人の原文と照合する。
  // その他の道具は従来の検査範囲を保ち、動画の一言などに混じった作業メモも退ける。
  if (name === "finish_cooking" && input && typeof input === "object") return Object.entries(input).flatMap(([key, value]) => key === "insight_skip_reason" ? [] : strings(value));
  if (name !== "propose_insight") return strings(input);
  const values = input && typeof input === "object" ? input as Record<string, unknown> : {};
  return ["label", "sentence", "inner"].flatMap(key => strings(values[key]));
}

type Reply = { stop_reason: string | null; content: { type: string; name?: string; text?: string; input?: unknown }[] };
export const replyHasInternalInstruction = (reply: Reply) => reply.content.some(b =>
  (b.type === "text" ? [b.text ?? ""] : b.type === "tool_use" ? toolReplyTexts(b.name, b.input) : []).some(hasInternalInstruction)
  || (b.type === "text" && !!b.text?.trim() && isPlaceholderText(b.text))
  || (b.type === "tool_use" && b.name === "propose_insight" && ["label", "sentence", "inner"].some(key => isPlaceholderText(String((b.input as Record<string, unknown> | undefined)?.[key] ?? "")))))
  || !reply.content.some(b => b.type === "tool_use" || (b.type === "text" && !!b.text?.trim()));

// 表示の遮断は内部メモ・仮文字・空応答に限る。意味や問いの推定を受け取る引数は持たない。
// 意味の監査は別に残す。語の一致を理由に、本人へエラーを出したり有料再生成したりしない。
export async function checkedReply<T extends Reply>(call: (note: string) => Promise<T>, canRetry: () => Promise<boolean> = async () => true): Promise<T> {
  const first = await call("");
  const internal = replyHasInternalInstruction(first);
  if (!internal) return first;
  if (first.stop_reason === "refusal" || first.stop_reason === "max_tokens") throw Error("中断した返事の内部指示を検出したため表示しない");
  if (!await canRetry()) throw Error("返事の内部指示を検出。再生成の上限に達した");
  const second = await call("同じ本人の発言に答え直す。以下は表示前の検査結果で、本人への話題ではない。\n内部の作業メモ・仮文字・空の返事を表示しない。本人に見せる自然な日本語と、必要な道具だけを返す。検査の説明や下書きは返さない。");
  if (replyHasInternalInstruction(second)) throw Error("返事に内部指示・仮文字が再び混入したため表示しない");
  return second;
}
