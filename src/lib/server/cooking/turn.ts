import type Anthropic from "@anthropic-ai/sdk";
import type { MaterialBook } from "./material-book";
import { exactSentence, selectCoveredScenes, needsContext, normalizeSaid, peakLast, sameSaying, sentencesOf, stripMetaLines, styleGuide, verbatimQuote } from "./signals";
import { COLOR_WORDS } from "./colors";

export const proposedInsight = (history: Anthropic.Beta.BetaMessageParam[]) =>
  history.some((m) => m.role === "assistant" && typeof m.content !== "string" && m.content.some((b) => b.type === "tool_use" && b.name === "propose_insight"));

// 「そろそろ結ぶ」：本人が会話を短く終えたいときに押す（10/23 社長「その人によっちゃその会話すらもめんどくさくなってしまう人もいる」）。
// 本人の言葉ではないので、引用・答えの長さには数えない（memory-note.ts の userUtterances）
export const WRAP_TEXT = "【結ぶ】本人が「そろそろ結ぶ」を押しました。";
export const WRAP_LABEL = "そろそろ結びたい";
const userTexts = (message: Anthropic.Beta.BetaMessageParam) => typeof message.content === "string" ? [message.content] : message.content.flatMap((b) =>
  b.type === "text" ? [b.text] : b.type === "tool_result" && typeof b.content === "string" ? [b.content] : []);

// 印は会話の記録だけに残す。本人の発言に同じ文字があっても、質問済み・例外にはしない。
export const KEEP_RETRY = "[[keep-retry]]";
const KEEP_MARKS = /\[\[keep(?:-retry|-skip:[^\]\r\n]*)?\]\]/gu;
export const stripKeepMarks = (text: string) => text.replace(KEEP_MARKS, "").replace(/\[\[question:[a-z_]+\]\]/gu, "");
export const keepMarks = (text: string) => (text.match(KEEP_MARKS) ?? []).filter((mark) => mark !== KEEP_RETRY).join("") + (text.match(/\[\[question:[a-z_]+\]\]/gu) ?? []).join("");
const assistantText = (m: Anthropic.Beta.BetaMessageParam) => m.role === "assistant" ? userTexts(m).join("\n") : "";
const answerText = (message?: Anthropic.Beta.BetaMessageParam) => message ? userTexts(message).join("\n").replace(/\[\[[^\]]+\]\]/gu, "").trim() : "";
const originalHistoryWords = (history: Anthropic.Beta.BetaMessageParam[]) => history.filter(message => message.role === "user").map(answerText)
  .filter(text => text && !/^【(?:開始|反応|結ぶ)】/u.test(text));
// 「それだけ」は一つの問いへの答えにもなる。全体を終えたい言葉とは分ける。
// 前置きも会話を終える言い方に限る。「卒業式は笑顔で終わりたい」など出来事の話を落とさない。
const endAnswer = /^(?:(?:ごめん(?:ね)?|すみません)[、,。\s]*)?(?:(?:今日は|今回は|もう|そろそろ|ここで|これで|このへんで|この辺で|大丈夫|(?:この)?(?:会話|お話)(?:は|を)|話すのは)[、,\s]*)*(?:(?:時間(?:が)?ない(?:から)?|疲れ(?:た|てる|ている)(?:から)?)[、,\s]*)?(?:もう[、,\s]*)?(?:ここまで(?:にしたい|でいい|で大丈夫|にしよう)?|(?:終わり|おしまい)(?:にしたい|にして|にしよう|でいい)|終わりたい|終わろう|もう話したくない|今日は話したくない|結びたい|言葉は(?:いい|いらない)から[、,\s]*(?:写真|動画)だけ(?:でいい|で結んで|動画にして)|(?:写真|動画)だけ(?:で結んで|動画にして))(?:です|だよ|よ|ね|ください)?[。！!]?$/u;
// 「写真だけでいい」は素材選択への答えにもなる。終了意思にも、思い出の言葉にも変えない。
const emptyAnswer = /^(?:うん|はい|そう|そうだね|わからない|分からない|わかんない|うまく言えない|思い出せない|覚えてない|理由は(?:わからない|分からない)|スキップ|パス|話したくない|それだけ|(?:写真|動画)だけでいい(?:です)?)[。！!]?$/u;
// 写真の一部を尋ねた「特にない」は、その問いへの答え。終了意思でも自己理解の根拠でもない。
const localNonAnswer = /^(?:(?:う[ー〜う]ん|うん|えっと|そうだね)[、,。\s]*)?(?:(?:特に(?:は)?|とくに(?:は)?|別に(?:は)?|べつに(?:は)?|何も|なにも)(?:ない|無い)|特にありません)(?:かな|かも|です|ね|よ)?[。！!]?$/u;
// 答えられないこと・終える意思は履歴に残すが、動画の字幕や自己理解の根拠にしない。
export const isNonMaterialAnswer = (text: string) => emptyAnswer.test(text.trim()) || localNonAnswer.test(text.trim()) || endAnswer.test(text.trim());

export function keepState(history: Anthropic.Beta.BetaMessageParam[]) {
  const texts = history.map(assistantText);
  return {
    asked: texts.some((text) => text.includes("[[keep]]") && stripKeepMarks(text).trim()),
    skipped: texts.some((text) => /\[\[keep-skip:[^\]\r\n]*\S[^\]\r\n]*\]\]/u.test(text)),
    retries: texts.filter((text) => text.includes(KEEP_RETRY)).length,
    wrapped: history.some((m) => m.role === "user" && userTexts(m).includes(WRAP_TEXT)),
  };
}

// 聞き直しの回数の印は記録専用で、AIへ渡さない（APIは assistant の直後の system を拒否する）。
export const withoutKeepRetry = (messages: Anthropic.Beta.BetaMessageParam[]) =>
  messages.filter((m) => assistantText(m) !== KEEP_RETRY);

// 提案や締めは、質問を見せ終えた履歴があるときだけ通す。同じ応答で質問と道具を出すのは未完了。
export function needsKeepRetry(history: Anthropic.Beta.BetaMessageParam[], message: Anthropic.Beta.BetaMessageParam, book?: MaterialBook | null): boolean {
  const state = keepState(history);
  const hasTool = message.role === "assistant" && typeof message.content !== "string"
    && message.content.some((b) => b.type === "tool_use" && ["propose_insight", "finish_cooking"].includes(b.name));
  const ended = endAnswer.test(answerText(history.filter(m => m.role === "user").at(-1)).replace(/^【反応】[^\n]*(?:\n|$)/u, ""));
  const alreadyAnswered = book && conversationReadiness(book).keepWords;
  const exhausted = book && replyTurn(history) >= 8;
  return hasTool && !ended && !alreadyAnswered && !exhausted && !state.asked && !state.skipped && !state.wrapped && state.retries < 2 && !keepState([message]).skipped;
}

// 質問のすぐ次の本人の返事だけ。開始合図・反応・内部の道具の結果は候補にしない。
export function keepReplies(history: Anthropic.Beta.BetaMessageParam[]): string[] {
  const replies: string[] = [];
  let waiting = false;
  for (const message of history) {
    if (message.role === "assistant") {
      if (assistantText(message) === KEEP_RETRY) continue;
      waiting = keepState([message]).asked;
    } else if (message.role === "user") {
      const texts = typeof message.content === "string" ? [message.content] : message.content.flatMap((b) => b.type === "text" ? [b.text] : []);
      if (waiting) replies.push(...texts.filter((text) => !/^【(?:開始|反応|結ぶ)】/u.test(text)).map((text) => text.replace(/\[\[photo:\d+\]\]/gu, "").trim()).filter(Boolean));
      waiting = false;
    }
  }
  return replies;
}

// 同じ写真への本人の返事を数える。印のない続きの返事も同じ話のまとまりとして数える。
export function photoTurnGuide(history: Anthropic.Beta.BetaMessageParam[], mediaCount: number): string | null {
  if (mediaCount < 2) return null;
  let current: number | null = null;
  let streakPhoto: number | null = null;
  let streak = 0;
  for (const message of history) {
    if (message.role !== "assistant" && message.role !== "user") continue;
    const texts = userTexts(message);
    const photos = texts.flatMap((text) => [...text.matchAll(/\[\[photo:(\d+)\]\]/gu)].map((match) => Number(match[1]))).filter((n) => n >= 1 && n <= mediaCount);
    if (photos.length) current = photos.at(-1)!;
    if (message.role !== "user" || !texts.some((text) => text.trim() && !/^【(?:開始|反応|結ぶ)】/u.test(text))) continue;
    if (current === null) continue;
    streak = current === streakPhoto ? streak + 1 : 1;
    streakPhoto = current;
  }
  if (streak < 3 || current === null) return null;
  return `写真${current}の話が${streak}往復続いています。回数だけで写真を切り替えず、本人が今話している場面を [[photo:${current}]] のまま受け止めてください。特に残したい理由は、本人が選んだ場面から聞き、別の写真へ結びつけません。別の場面に移るのは本人が話題を変えたときか、本人が別の素材を選んだときだけ。`;
}

export type ConfirmedInsight = { label: string; sentence: string; inner: string; toolUseId: string };

// 一度でも合意したかではなく、最後の提案と、その道具に返された最新の反応を照合する。
// finish_cooking が書き直した文は使わない。本人が画面で確かめた原文だけを取り出す。
export function confirmedInsight(history: Anthropic.Beta.BetaMessageParam[]): ConfirmedInsight | null {
  let latest: ConfirmedInsight | null = null;
  let accepted = false;
  for (const message of history) {
    if (message.role === "assistant" && typeof message.content !== "string") {
      for (const block of message.content) {
        if (block.type !== "tool_use" || block.name !== "propose_insight") continue;
        accepted = false;
        const input = block.input as Partial<ConfirmedInsight> | null;
        latest = input && [input.label, input.sentence, input.inner].every(value => typeof value === "string" && value.trim())
          ? { label: input.label!, sentence: input.sentence!, inner: input.inner!, toolUseId: block.id } : null;
      }
    }
    if (message.role !== "user" || !latest) continue;
    const reactions = typeof message.content === "string" ? [message.content] : message.content.flatMap(block =>
      block.type === "tool_result" && block.tool_use_id === latest!.toolUseId && typeof block.content === "string" ? [block.content]
      : block.type === "text" ? [block.text] : []);
    for (const text of reactions) {
      if (!text.startsWith("【反応】")) continue;
      accepted = /^【反応】合ってる(?:！|!|\s|$)/u.test(text);
    }
  }
  return accepted ? latest : null;
}

export const insightConfirmed = (history: Anthropic.Beta.BetaMessageParam[]) => confirmedInsight(history) !== null;

// 本人の素材と映像の観察を分ける。これは原文の有無であり、意味のつながりを承認する判定ではない。
export function conversationReadiness(book: MaterialBook) {
  const owner = book.items.filter(item => item.source === "owner" && item.sure === true && !item.retired && !item.supersededBy);
  const words = owner.filter(item => {
    const text = item.text.replace(/\[\[[^\]]+\]\]/gu, "").trim();
    return text.split(/[。！？!?\n]+/u).some(sentence => sentence.trim() && !isNonMaterialAnswer(sentence));
  });
  const mediaId = owner.filter(item => item.mediaId).at(-1)?.mediaId;
  const sceneWords = words.filter(item => item.mediaId && ["scene", "words", "peak", "contrast"].includes(item.kind));
  const evidence = [...new Set(words.flatMap(item => ownWords([item.text]).flatMap(sentencesOf)).filter(sentence => !isNonMaterialAnswer(sentence)).map(normalizeSaid).filter(text => text.length >= 2))];
  return { mediaId, sceneWords: sceneWords.length > 0, currentSceneWords: sceneWords.some(item => item.mediaId === mediaId), keepWords: words.some(item => item.kind === "keep"), evidenceCount: evidence.length };
}

export type MaterialPhase = { phase: "question" | "receive" | "insight" | "finish"; keepDue: boolean; correctionKey?: string; focusKey?: string; reviewSpokenReason?: boolean };
// 開始の案内を1回目とする応答回。本人の答えを6回受けた7回目から仮説を確かめる。
export const replyTurn = (history: Anthropic.Beta.BetaMessageParam[]) => history.filter(m => m.role === "user").length;
const proposalCount = (history: Anthropic.Beta.BetaMessageParam[]) => history.filter(m => m.role === "assistant" && typeof m.content !== "string" && m.content.some(b => b.type === "tool_use" && b.name === "propose_insight")).length;
export function materialTurnPhase(history: Anthropic.Beta.BetaMessageParam[], book?: MaterialBook | null): MaterialPhase {
  const count = replyTurn(history), state = keepState(history), proposals = proposalCount(history);
  const last = history.filter(m => m.role === "user").at(-1), lastWords = answerText(last);
  const lastAssistant = history.filter(m => m.role === "assistant" && assistantText(m) !== KEEP_RETRY).at(-1);
  const correction = /^【反応】(?:ちょっと違うかも|違うかな)/u.test(lastWords);
  // 仮説への「違う」に添えた終了希望も、訂正の聞き直しや再提案より先に受け取る。
  if (endAnswer.test(lastWords.replace(/^【反応】[^\n]*(?:\n|$)/u, ""))) return { phase: "finish", keepDue: false };
  if (proposals) {
    if (correction && proposals < 2) return /^【反応】[^\n]*$/u.test(lastWords)
      ? { phase: "question", keepDue: false, correctionKey: "deepen_detail" }
      : { phase: "insight", keepDue: false };
    const correcting = lastAssistant && assistantText(lastAssistant).includes("[[question:deepen_detail]]")
      && history.some(m => m.role === "user" && /^【反応】(?:ちょっと違うかも|違うかな)/u.test(answerText(m)));
    if (correcting && proposals < 2 && lastWords && !isNonMaterialAnswer(lastWords)) return { phase: "insight", keepDue: false };
    return { phase: "finish", keepDue: false };
  }
  if (state.wrapped) return { phase: "finish", keepDue: false };
  // 一度の「うん」「分からない」は承諾や、その問いだけの行き詰まりでもある。語だけで終了しない。
  const ready = book ? conversationReadiness(book) : null;
  const legacyEvidence = ready ? 0 : new Set(ownWords(originalHistoryWords(history))
    .flatMap(sentencesOf).filter(text => !isNonMaterialAnswer(text)).map(normalizeSaid).filter(text => text.length >= 2)).size;
  const keepAnswered = ready ? ready.keepWords : keepReplies(history).some(words => !isNonMaterialAnswer(words));
  // いま選び直した写真には、前の写真の出来事を当てはめない。問いのキーが同じでも場面は別。
  if (count < 8 && ready?.mediaId && !ready.currentSceneWords && last && userTexts(last).some(text => /\[\[photo:\d+\]\]/u.test(text))) {
    return { phase: "question", keepDue: false, focusKey: book?.reading?.clips?.[ready.mediaId] ? "clip_moment" : "photo" };
  }
  // 8回目は理由を言えなくても、それまでの原文を読み返す。新しい写真の選択も古い根拠を消さない。
  // つながりを言えない場合は canFinishCooking で原文付きの省略理由を確かめ、仮説を創作しない。
  if (count >= 7 && (ready ? ready.sceneWords && (count >= 8 || keepAnswered || state.skipped) && ready.evidenceCount >= 2 : legacyEvidence >= 2)) return { phase: "insight", keepDue: false };
  // 理由は別の問いへの返事にも含まれる。7回目は原文を読み、回答済みなら同じ応答で確かめられる。
  if (count === 7 && ready?.sceneWords && ready.evidenceCount >= 2) return { phase: "question", keepDue: !state.asked, reviewSpokenReason: true };
  if (count >= 8) return { phase: "finish", keepDue: false };
  if (ready && count > 1 && !ready.mediaId && !book!.askedQuestionIds.includes("pick")) return { phase: "question", keepDue: false, focusKey: "pick" };
  if (ready?.mediaId && !ready.currentSceneWords) {
    const key = book?.reading?.clips?.[ready.mediaId] ? "clip_moment" : "photo";
    if (!book!.askedQuestionIds.includes(key)) return { phase: "question", keepDue: false, focusKey: key };
  }
  const keepDue = count >= 4 && !keepAnswered && !state.asked && !state.skipped && !isNonMaterialAnswer(lastWords) && (!ready || ready.currentSceneWords);
  return { phase: "question", keepDue };
}

// モデルへの依頼文だけでなく、提案ツールを渡す条件にも使う。
export function canProposeInsight(history: Anthropic.Beta.BetaMessageParam[], book?: MaterialBook | null): boolean {
  const phase = materialTurnPhase(history, book);
  if (replyTurn(history) < 7 || (phase.phase !== "insight" && !phase.reviewSpokenReason)) return false;
  return !book || conversationReadiness(book).evidenceCount >= 2;
}

// 残す理由を聞いた印だけでは、本人が確かめる段階を飛ばせない。
export function canOfferFinish(history: Anthropic.Beta.BetaMessageParam[], book?: MaterialBook | null): boolean {
  const phase = materialTurnPhase(history, book);
  return phase.phase === "finish" || phase.phase === "insight" || !!phase.reviewSpokenReason;
}

export function canFinishCooking(history: Anthropic.Beta.BetaMessageParam[], book: MaterialBook | null | undefined, input: unknown): boolean {
  if (!canOfferFinish(history, book)) return false;
  if (materialTurnPhase(history, book).phase === "finish" || proposedInsight(history)) return true;
  // 原文が二つあっても、その人について言えるつながりがなければ創作しない。
  // 直前の「特にない」だけを全体の不足にせず、既にある原文を読み返したことを確かめる。
  const reason = input && typeof input === "object" && "insight_skip_reason" in input ? input.insight_skip_reason : null;
  if (!reason || typeof reason !== "object" || !("explanation" in reason) || !("evidence" in reason)
    || typeof reason.explanation !== "string" || [...reason.explanation.trim()].length < 12
    || !Array.isArray(reason.evidence) || reason.evidence.length !== 2) return false;
  const source = book ? book.items.filter(item => item.source === "owner" && item.sure && !item.retired && !item.supersededBy).map(item => item.text)
    : originalHistoryWords(history);
  const evidence = ownWords(source).flatMap(text => [text, ...sentencesOf(text)]).filter(text => !isNonMaterialAnswer(text));
  const checked = reason.evidence.filter((text): text is string => typeof text === "string" && !isNonMaterialAnswer(text)
    && evidence.some(original => normalizeSaid(original) === normalizeSaid(text)));
  return checked.length === 2 && new Set(checked.map(normalizeSaid)).size === 2;
}

export function turnGuide(history: Anthropic.Beta.BetaMessageParam[], utterances: string[], mediaCount = 0, book?: MaterialBook | null): string | null {
  const proposed = proposedInsight(history), count = replyTurn(history);
  const phase = materialTurnPhase(history, book);
  if (phase.correctionKey || (proposed && history.at(-1)?.role === "assistant")) return null;
  if (phase.phase === "finish") return "ここまでに話した本人の言葉と選んだ素材で finish_cooking へ進んでください。追加の問いや仮説は作らず、材料が足りなければ仮説を省いて finish_cooking へ。残したい理由がなければ最後の本人の一言は空にします。";
  if (proposed && phase.phase === "insight") return "本人が言い直してくれた内容を中心に、一度だけ仮説を確かめ直してよい。訂正前の理解は撤回し、原文の根拠がなければ仮説を省いて finish_cooking へ。再提案にも本人の確認を待つ。";
  if (!proposed && phase.phase === "insight") return "ここからは話を増やさず確かめる段階です。既に話した本人の異なる原文を読み返し、一案を propose_insight で本人に確かめてください。直前の一問に『特にない』『分からない』と答えたことを理由に、自己理解の確認全体を省かない。二つの原文があっても推測なしにつながりを言えない場合だけ、finish_cooking の insight_skip_reason に検討した二つの原文と、何が不足するかを記録して省けます。診断や不足の説明を本人の言葉・字幕・仮説へ混ぜない。";
  if (proposed) return null;
  const lastWords = answerText(history.filter(m => m.role === "user").at(-1));
  const keep = emptyAnswer.test(lastWords) || localNonAnswer.test(lastWords)
    ? "いまの短い返事を、理由が揃ったことや会話全体の終了意思にしない。『特にない』は直前の一問への答えなので、その問いを取り下げて既に話した出来事に戻る。本人が前に話した言葉は消えない。直前の問いへの承諾なら受け取り、分からないなら写真で指せるもの・一つの動きへ一度だけ小さくする。『それだけ』ならその話を掘り足さず、『スキップ』『話したくない』ならその問いを取り下げる。理由の別表現を重ねず、この回に指定された段階を進める。本人が全体を終えたいと言っていないquestion段階でfinish_cookingへは進まない。"
    : phase.keepDue ? "残したい理由の問いは候補です。まず直前の答えを読み、理由をすでに自分から話していたら聞き直さず [[keep-skip:理由は本人の原文で回答済み]] を記録する。まだなく、今の場面から自然に聞けるときだけ一問聞いて [[keep]] を付ける。本人の訂正・質問・話題の拒否への返事が先。回数のために話を遮らない。" : styleGuide(utterances);
  return [`いまは${count}回目の応答です。通常は6〜8往復を目安にし、仮説の提案は7回目から。残したい理由への返事を受けただけで提案へ飛ばさず、本人の場面・出来事・残す理由のうち、今の話に必要な一か所を聞きます。すでに話したことは聞き直さず、回数を埋める相づちや新しい場面探しはしません。`, keep, photoTurnGuide(history, mediaCount)].filter(Boolean).join("\n");
}

export function reflectionGuide(history: Anthropic.Beta.BetaMessageParam[], utterances: string[], mediaCount = 0, book?: MaterialBook | null): string {
  return [turnGuide(history, utterances, mediaCount, book), "本人の言い直しがあれば、それを今回の理解の中心にする。仮説は外れても言い直せる具体的な一案。負担・我慢・願望を本人の発言より先に決めない。場所と物は会話か写真メモにある呼び名だけ。話していない場面に会話由来のキャプションを作らない。理由を聞くときは選択肢で答えを用意しない。両方・どちらでもないと言った二つは再び選ばせず、その二択を取り下げて本人が話した具体的なことに戻る。"].filter(Boolean).join("\n");
}

// 動画の場面の役（語りの背骨・docs/inner-design.md 第3版）。before＝行く前、turn＝想像とちがったこと、moment＝そのほかの場面。山場は peak_media。
export type Beat = "before" | "moment" | "turn";

// 場面の一言に使える本人の言葉の長さ（動画で読みきれる長さ。長い一言は、その場面を少し長く見せる：video/src/schema.ts）
export const SAID_MAX = 28;

// 写真ごとの本人の言葉（10/18 Codexの見直し：ほかの写真の話・言い直し・伝聞を、その写真の本人の言葉として出さない）。
// 「どの写真の話か」をAIの判断ではなく、会話の並びで決める。迷うものは使わない（一言が減るだけで、まちがった言葉は出ない）。
// - 写真に向けた返事：REMORIがその写真を見せた（[[photo:番号]]）すぐあとの本人の返事と、本人がさわって選んだ写真といっしょに書いた言葉
// - その写真の話のまとまり：写真に向けた返事と、そのあと別の写真に向けた返事が来るまでの続きの返事（同じ写真をもう一度見せたときの返事もふくむ）
// - 写真を見せる前に本人が話した場面（どの写真にも向いていない返事）は、REMORIがすぐ次の発言でその言葉を受けてその場面の写真を見せ、
//   本人の言葉がその写真の写真メモといちばん重なり、本人のその次の返事に言い直しがなければ、その写真に向けた返事にする
//   （10/18 通し確認：「川が水色できれいだった」のあとに川の写真を見せた。Codexの見直し：同じ言葉だけでは、空の写真にも付いてしまう）
// - まとまりのどこかに言い直し（「いや、」「ちがうよ」「〜じゃなくて」「さっきの写真」「それは〜の話」など）があれば、その写真は「迷う写真」。
//   「部活の話」「今日のこと」のような、ふつうの話の「の話」「のこと」は言い直しにしない（10/18 通し確認で山場の一言が消えたため）。
//   「さっき」「前の」のように前の話を指す言い直しなら、ひとつ前の写真も「迷う写真」にする
// - 迷う写真は、本人の言葉も写真メモの言葉も使わない。本人が話した写真（talkedAbout）は、写真メモの言葉を使わない（メモと本人の話が食い違うことがあるため）
// 同じ写真の話が続くときは、REMORIが発言にもう一度その写真を置く（persona.ts の「写真の見せ方」）
const CORRECTION_HINT = new RegExp([
  "^(?:ちがう|違う|ちがいます|違います)", // 返事の頭で打ち消す
  // 「いや、海の話だよ」「ううん、それは朝の写真」。問いへの「いや、前来たときは気づかなかった」は答えなので除く（10/18 通し確認）
  "^(?:いや|いやいや|いいえ|ううん)[、,。\\s]*[^。！？!?]*(?:の話|のこと|写真|じゃな|ではな|違|ちが)",
  // 「いや、海だよ」「いいえ、湖です」（短い「〜だよ／です」で、何かを言い直す）
  "^(?:いや|いやいや|いいえ|ううん)[、,。\\s]*[^。！？!?、]{1,12}(?:だよ|です|だった|でした|だね)(?:[。！!]|$)",
  // 「海じゃなくて湖だよ」（何が写っているかの言い直し）。「誰かに見せるやつじゃなくて、自分で持っときたい」のような比べる言い方は除く
  "(?:じゃなく|ではなく)て?[^。！？!?]*(?:だよ|だった|です|でした|だね|のこと|の話|の写真)(?:[。！？!?]|$)",
  "じゃないよ|じゃないです|ではないです",
  // 「あ、違った。海の話だった」「ごめん、ちがう」「それ違うよ」。「思ってたのと違った」「全然違った」のような比べる言い方は除く
  "(?:^|[、。！!？?\\s])(?:あ|ああ|えっと|ごめん|いや)?[、,\\s]*(?:違|ちが)(?:う|った|います|いました)(?:よ|わ|ね)?(?:[、。！!]|$)",
  "(?:それ|これ|あれ)(?:は|、)?\\s*(?:違|ちが)(?:う|った|います)",
  "(?:この|その|あの|さっきの|前の|別の|最初の|次の)写真", // どの写真の話かを言い直す
  "もう(?:一|1|ひと)枚|ほかの写真|他の写真|そっちじゃ|こっちじゃ|そっちの方|そっちのほう", // 「水色の川はもう一枚のほうだよ」
  "さっき(?:の|言っ)", // 「さっきのは駅」
  "(?:それ|これ|あれ|さっき|いまの|今の)(?:は|って).{0,12}(?:の話|のこと)", // 「それは駅の話」
].join("|"), "u");
const BACK_REFERENCE = /さっき|前の|最初の|その前|ひとつ前|1つ前/u;

export type PhotoWords = { said: Map<number, string[]>; doubtful: Set<number>; talkedAbout: Set<number> };

// 2つの文に、漢字かカタカナをふくむ同じ2文字があるか（「川が水色で〜」と「あの川の水色、〜」の「水色」）
const contentPairs = (text: string) => {
  const chars = [...normalizeSaid(text.replace(/\[\[(?:photo:\d+|pick)\]\]/g, ""))];
  const pairs = new Set<string>();
  for (let i = 0; i < chars.length - 1; i++) {
    const pair = chars[i] + chars[i + 1];
    if (/[\p{Script=Han}\p{Script=Katakana}]/u.test(pair)) pairs.add(pair);
  }
  return pairs;
};
const shared = (a: string, b: string) => {
  const mine = contentPairs(a);
  return [...contentPairs(b)].filter((pair) => mine.has(pair)).length;
};
// 何が写っているかの手がかり：漢字・カタカナのひと続き（川・海・空・雲海…）を、まるごとの言葉として比べる
// （「海」と「雲海」は別の言葉・10/18 Codexの見直し3回目）。色の言葉は除く（「水色の川」の話を「水色の空」のメモに結びつけない）
const things = (text: string) => {
  let rest = text;
  for (const word of COLOR_WORDS) rest = rest.split(word).join(" ");
  return new Set(rest.match(/[\p{Script=Han}\p{Script=Katakana}ー々]+/gu) ?? []);
};
const sameThings = (a: string, b: string) => {
  const mine = things(a);
  return [...things(b)].filter((c) => mine.has(c)).length;
};
// 写真を見せる前に話した場面を、あとから見せた写真 shown に結びつけてよいか（10/18 Codexの見直し：同じ言葉をREMORIが使っただけでは決めない）：
// REMORIがその言葉を受けて写真を見せ、かつ、本人の言葉に出てきたもの（色の言葉を除く）が、その写真の写真メモと重なること。
// "clear"＝その写真のメモがいちばん重なる。"same"＝ほかの写真のメモも同じくらい重なる（川の写真が2枚）→ 本人の次の返事が
// 同じものの話を続けたとき（確かめた）だけ結びつける（Codexの見直し：本人が写真を確かめていないのに付けない）。ほかの写真のメモのほうが重なるなら結びつけない
function pointsTo(said: string, remori: string, shown: number | null, memos: (string | undefined)[]): "clear" | "same" | null {
  if (shown === null || !shared(said, remori)) return null;
  const score = (n: number) => sameThings(said, memos[n - 1] ?? "");
  const mine = score(shown);
  if (mine === 0) return null;
  const others = memos.map((_, i) => (i + 1 === shown ? 0 : score(i + 1)));
  if (others.some((o) => o > mine)) return null;
  return others.some((o) => o === mine) ? "same" : "clear";
}

export function photoReplies(history: Anthropic.Beta.BetaMessageParam[], memos: (string | undefined)[] = []): PhotoWords {
  const textsOf = (m: Anthropic.Beta.BetaMessageParam) =>
    typeof m.content === "string" ? [m.content] : m.content.flatMap((b) => (b.type === "text" ? [b.text] : b.type === "tool_result" && typeof b.content === "string" ? [b.content] : []));
  const ownText = (text: string) => text.replace(/^【反応】.*(?:\n|$)/u, "").replace(/\[\[photo:\d+\]\]/g, "").trim();
  // 本人の返事を順に並べ、どの写真に向けた返事か（すぐ前のREMORIの発言の写真・本人が選んだ写真）を付ける
  const replies: { photo: number | null; text: string }[] = [];
  let shown: number | null = null;
  // 写真を見せる前に話した場面：その返事（unanchored）と、次のREMORIの発言で見せた写真（late）
  let unanchored: { photo: number | null; text: string } | null = null;
  let late: { photo: number; how: "clear" | "same" } | null = null;
  for (const message of history) {
    const texts = textsOf(message);
    const photos = texts.flatMap((t) => [...t.matchAll(/\[\[photo:(\d+)\]\]/g)].map((x) => Number(x[1])));
    if (message.role === "assistant") {
      shown = photos.length ? photos.at(-1)! : null;
      // REMORIが本人の言葉を受けてその写真を見せ、本人の言葉がその写真のメモといちばん重なるときだけ。別の話題に移っただけなら結びつけない
      const how = unanchored ? pointsTo(unanchored.text, texts.join("\n"), shown, memos) : null;
      late = how && shown !== null ? { photo: shown, how } : null;
      continue;
    }
    const reply = { photo: photos.length ? photos.at(-1)! : shown, text: texts.map(ownText).filter(Boolean).join("\n") };
    // 前の返事の場面の写真をREMORIが見せ、本人が言い直さなかったら、前の返事をその写真に向けた返事にする
    // 同じくらい重なる写真のときは、本人が「そう」「うん」「これ」のように認めてから、同じものの話を続けたときだけ（Codexの見直し2回目）
    const confirmed = /^(?:そう|うん|これ|この|それ|ほんと|まさに)/u.test(reply.text) && sameThings(unanchored?.text ?? "", reply.text) > 0;
    if (unanchored && late && !CORRECTION_HINT.test(reply.text) && (late.how === "clear" || confirmed)) {
      unanchored.photo = late.photo;
    }
    unanchored = reply.photo === null && reply.text ? reply : null;
    late = null;
    replies.push(reply);
    shown = null; // 写真に向けた返事は、すぐあとの1回だけ
  }
  // 写真ごとの話のまとまりに分け、言い直しの気配があれば「迷う写真」にする
  const doubtful = new Set<number>();
  const talkedAbout = new Set<number>();
  const linked: { photo: number; text: string }[] = [];
  let thread: number | null = null;
  let previous: number | null = null;
  for (const reply of replies) {
    if (reply.photo !== null && reply.photo !== thread) { previous = thread; thread = reply.photo; }
    if (thread === null) continue;
    if (reply.text) talkedAbout.add(thread);
    if (CORRECTION_HINT.test(reply.text)) {
      doubtful.add(thread);
      if (previous !== null && BACK_REFERENCE.test(reply.text)) doubtful.add(previous);
    }
    if (reply.photo !== null && reply.text) linked.push({ photo: reply.photo, text: reply.text });
  }
  const said = new Map<number, string[]>();
  for (const { photo, text } of linked) {
    if (doubtful.has(photo)) continue;
    said.set(photo, [...(said.get(photo) ?? []), text]);
  }
  return { said, doubtful, talkedAbout };
}

// 伝聞の文：すぐあとに「って」「と言」「とか」「と思」「と聞」が続く文（「最高だった！って友達が言ってた」の「最高だった！」）。
// 「最高だった！また行きたい！って〜」のように、！や？で続けて言った文は、まとめて伝聞にする
function reportedSentences(reply: string): Set<string> {
  const sentences = sentencesOf(reply);
  const out = new Set<string>();
  let from = 0;
  sentences.forEach((s, i) => {
    const at = reply.indexOf(s, from);
    const end = at < 0 ? from : at + s.length;
    from = end;
    const after = reply.slice(end).replace(/^[\s、,。．！？!?…]*/u, "");
    if (!/^(?:って|と言|とい|とか|と思|と聞)/u.test(after)) return;
    out.add(s);
    for (let j = i - 1; j >= 0 && /[！？!?]$/u.test(sentences[j]); j--) out.add(sentences[j]);
  });
  return out;
}

// かっこの範囲（開きから閉じまで。閉じがなければ返事の終わりまでで、閉じていないしるしを付ける）
const QUOTE_PAIRS: Record<string, string> = { "「": "」", "『": "』", "“": "”", "‘": "’", "《": "》", "〈": "〉", "【": "】", '"': '"', "＂": "＂" };
function quoteRanges(text: string): { from: number; to: number; closed: boolean }[] {
  const ranges: { from: number; to: number; closed: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const close = QUOTE_PAIRS[text[i]];
    if (!close) continue;
    const end = text.indexOf(close, i + 1);
    ranges.push({ from: i, to: end < 0 ? text.length : end + 1, closed: end >= 0 });
    i = end < 0 ? text.length : end;
  }
  return ranges;
}
const REPORT_TAIL = /^(?:って|と言|とい|とか|と思|と聞)/u;

// 返事を、本人の一文として使ってよい文のかたまりに分ける（文は手を加えず元のまま）。次の文は外し、外した文の前後は別のかたまりにする
// （もとは続いていなかった文を、続けて使わない）：
// - かっこの途中で切れている文（「楽しかった。最高。また来たい」の「最高。」のような引用の中の文や、引用をまたいだ文、閉じていないかっこの文）。
//   かっこを文の中に全部ふくむ文（ゆうとが「流されるしかない」って言って、それで笑った）は、本人が言った一文なので、まるごとなら使える
// - 伝聞の文と、そのあとの「って友達が言ってた。」のような伝聞の続き（文の頭が「って」「と言」など）
function ownRuns(reply: string): string[][] {
  const ranges = quoteRanges(reply);
  const reported = reportedSentences(reply);
  const runs: string[][] = [];
  let run: string[] = [];
  let from = 0;
  for (const s of sentencesOf(reply)) {
    const at = reply.indexOf(s, from);
    const start = at < 0 ? from : at;
    const end = start + s.length;
    from = end;
    // 閉じていないかっこ（途中で切れた返事）をふくむ文も使わない
    const cut = ranges.some((r) => r.from < end && r.to > start && (!r.closed || r.from < start || r.to > end));
    if (cut || reported.has(s) || REPORT_TAIL.test(s)) {
      if (run.length) runs.push(run);
      run = [];
      continue;
    }
    run.push(s);
  }
  if (run.length) runs.push(run);
  return runs;
}

// 本人の一文として使ってよい文（色の言葉の確かめに使う：visuals.ts）
export const ownSentences = (reply: string) => ownRuns(reply).flat();
// 一文の中のかっこ（人の言葉）を取り除いた残り。色の言葉が本人の言葉の中にあるかを見るため（「友達は『水色がきれい』と言っていた」の水色は数えない）
export const outsideQuotes = (sentence: string) => {
  let out = "";
  let at = 0;
  for (const r of quoteRanges(sentence)) { out += sentence.slice(at, r.from) + "　"; at = r.to; }
  return out + sentence.slice(at);
};

// 本人の言葉として使ってよい文だけを、手を加えずに残す（山場の「本人の言葉」quote と、おわりの「残したい理由」keep_quote の照合に使う）。
// かっこを取り除いた切れはし（「とは思わなかった」）や、引用の途中の文は出ない（10/18 Codexの見直し⑨）
export function ownWords(utterances: string[]): string[] {
  return utterances.flatMap((u) => ownRuns(u).map((run) => run.join("")));
}

// 場面の一言を確かめる（10/18 Codexの見直し：切り取ると意味が変わる・ほかの写真の言葉・つなげた言葉・伝聞を出さない）。出してよいのは次の2つだけで、ほかは一言を出さない：
// - その写真に向けた本人の返事の一文と、まるごと同じ → 本人の言葉（said。動画で「」）。引用の途中の文・伝聞の文は使わない（ownRuns）
// - 本人が話していない写真の、写真メモ（何が写っているか）にそのまま書いてある言葉 → そのまま（AIがつないだ言葉は、メモに無いので出ない）
// 「迷う写真」は、どちらも使わない
export function checkCaption(caption: string, mediaNumber: number, words: PhotoWords, memo = ""): { caption: string; said: boolean } {
  const text = caption.trim().replace(/^[「『“"]+|[」』”"]+$/g, "");
  const target = normalizeSaid(text);
  if (!target || isNonMaterialAnswer(text) || words.doubtful.has(mediaNumber)) return { caption: "", said: false };
  for (const reply of words.said.get(mediaNumber) ?? []) {
    const whole = ownRuns(reply).flat().find((s) => normalizeSaid(s) === target);
    if (whole && [...whole].length <= SAID_MAX + 2) return { caption: whole.replace(/[。．.]+$/u, ""), said: true };
  }
  if (!words.talkedAbout.has(mediaNumber) && [...target].length >= 2 && normalizeSaid(memo).includes(target)) return { caption: text, said: false };
  return { caption: "", said: false };
}

// 同じ本人の言葉を、動画で2回見せない（10/18 通し確認）：場面の一言が、本人の言葉の場面（quote）か、おわりの一文（keep_quote）と
// 同じ話なら、場面の一言のほうを出さない（おわりと本人の言葉の場面のほうが大きく、長く出るため）。一言がなくなった場面は役なし
// 演出のある場面（keep）は、演出と、そのもとになった本人の一言をいっしょに残す（10/18 Codexの見直し）
export function withoutRepeats<S extends { media_id: string; caption: string; said: boolean; beat: Beat }>(
  scenes: S[], quote: string, keepQuote: string, keep: Set<string> = new Set(),
): S[] {
  return scenes.map((s) =>
    s.caption && !keep.has(s.media_id) && [quote, keepQuote].some((words) => words && sameSaying(s.caption, words))
      ? { ...s, caption: "", said: false, beat: "moment" as Beat }
      : s,
  );
}

// 場面の役を決まりに直す（最後に使う場面がそろってから、video/plan.mjs でもう一度同じ決まりで直す）：
// 「行く前は、」は最初の場面だけ、「でも、」は2つ目以降の1場面だけ。どちらも本人の言葉そのままの一言があるときだけ。山場は役なし
export function settleBeats<S extends { beat: Beat; said: boolean }>(scenes: S[], isPeak: (s: S) => boolean): S[] {
  let turned = false;
  return scenes.map((s, i) => {
    let beat: Beat = "moment";
    if (!isPeak(s) && s.said && s.beat === "before" && i === 0) beat = "before";
    if (!isPeak(s) && s.said && s.beat === "turn" && i > 0 && !turned) { beat = "turn"; turned = true; }
    return { ...s, beat };
  });
}

export function finishScenes<T extends { id: string; kind: string }>(
  input: { scenes: { media: number; caption: string; beat?: Beat }[]; peak_media?: number }, media: T[],
  words: PhotoWords = { said: new Map(), doubtful: new Set(), talkedAbout: new Set() }, memos: (string | undefined)[] = [],
) {
  const seen = new Set<string>();
  const scenes = input.scenes.flatMap((s) => {
    const m = media[s.media - 1];
    if (!m || seen.has(m.id)) return [];
    seen.add(m.id);
    return [{ media_id: m.id, kind: m.kind, ...checkCaption(s.caption, s.media, words, memos[s.media - 1] ?? ""), beat: s.beat ?? ("moment" as Beat) }];
  });
  // AIが選ばなかった素材も補う。本人の返事があるなら、その写真に向けた一文だけを使う。
  const order = new Map(media.map((m, i) => [m.id, i]));
  for (const [index, m] of media.entries()) {
    if (seen.has(m.id)) continue;
    const own = (words.said.get(index + 1) ?? []).flatMap(ownSentences)
      .map((text) => checkCaption(text, index + 1, words)).find((s) => s.said);
    const scene = { media_id: m.id, kind: m.kind, ...(own ?? { caption: "", said: false }), beat: "moment" as Beat };
    const at = scenes.findIndex((s) => order.get(s.media_id)! > index);
    scenes.splice(at < 0 ? scenes.length : at, 0, scene);
  }
  // 既存の場面どうしの順番は保ち、抜けた素材を撮影順（日時不明分は本人の順）で間に足す。
  const peak = input.peak_media ? media[input.peak_media - 1] : undefined;
  const kept = peakLast(selectCoveredScenes(scenes, 12, (s) => s.media_id === peak?.id), peak?.id ?? null);
  return { scenes: settleBeats(kept, (s) => s.media_id === peak?.id), peak_media_id: peak?.id ?? null };
}

// 文の頭のつなぎの言葉（「でも」「だけど」「まあ、」など）だけを外す。残りは本人の言葉が続いたままの形（途中を切らない）。
// 「でもこの4人だと、説明しなくても同じとこで笑えるんだよね」→「この4人だと、〜」（10/18 通し確認で、おわりの一文が「でも」で消えたため）。
// 理由をつなぐ言葉（だから・それで・なので）や「それ」「そこ」は、前の話がないと意味が変わるので外さない（needsContext で使わない）
export function withoutLink(sentence: string): string {
  // 「それに、」「あと、」と、言いよどみ（「うーん、」「えっと、」）は読点のときだけ（「それにしても」「あとで」を切らない）
  const rest = sentence.replace(/^(?:(?:でも|だけど|けど|やっぱり|やっぱ)(?:さ|ね)?|(?:あと|まあ|なんか|それに|うーん|うん|えっと|えーと|んー|あー)(?:さ|ね)?(?=[、,]))[、,\s]*/u, "");
  return [...normalizeSaid(rest)].length >= 4 ? rest : sentence;
}

// 訂正を元の履歴へ書き戻さず、候補の出所だけを失効させる。
// 「鬼じゃなくて帯だよ」のように本人が明示して取り消した同じ語が、前の原文にある場合だけ扱う。
// 別の言葉への置換・意味の推測はしない。引用された他人の訂正と、現在より後の原文も消さない。
export function quoteCandidateSources(utterances: string[]): { text: string; superseded: boolean }[] {
  const sources: { text: string; superseded: boolean }[] = [];
  for (const text of utterances) {
    for (const sentence of ownSentences(text)) {
      const own = outsideQuotes(sentence);
      if (!CORRECTION_HINT.test(own)) continue;
      const match = own.match(/(?:^|[、,。])\s*(?:あ|いや|ううん|ごめん)?[、,\s]*([^、,。！？!?]{1,24}?)(?:じゃなく|ではなく)て/u);
      const withdrawn = match?.[1].trim();
      if (!withdrawn) continue;
      for (const source of sources) {
        if (outsideQuotes(source.text).includes(withdrawn)) source.superseded = true;
      }
    }
    sources.push({ text, superseded: false });
  }
  return sources;
}

// 本人の文だけを候補にする。短く独立して読める文を優先し、言いよどみ・長さで選びにくくする。
export function quoteCandidates(utterances: string[]): string[] {
  const score = (s: string) => (s.match(/えっと|えーと|うーん|なんか|あの[、,]|その[、,]/gu) ?? []).length * 30 + Math.abs([...s].length - 24);
  const current = quoteCandidateSources(utterances).filter(source => !source.superseded).map(source => source.text);
  return [...new Set(ownWords(current).flatMap(sentencesOf))]
    // 訂正操作そのものは前の誤りを前提とするため、独立した動画の一文の候補には並べない。
    .filter((s) => [...s].length <= 60 && !isNonMaterialAnswer(s) && !needsContext(s) && !CORRECTION_HINT.test(outsideQuotes(s)) && !/^(?:うん|そう|はい|えっと|なんか)[、。!！\s]*$/u.test(s))
    .sort((a, b) => score(a) - score(b));
}

export function finishQuote(quote: string, utterances: string[]): string {
  const found = (isNonMaterialAnswer(quote) ? undefined : verbatimQuote(quote, utterances)) ?? quoteCandidates(utterances)[0];
  return found ? withoutLink(found) : ""; // 引用できる一文がなければ、言葉の場面を省く。AIの文には戻さない。
}

// 動画のおわり（残したい理由）に出す本人の一文（依頼1015_02、Codexの意見を受けて Claude 決定）。
// 本人の発言にそのまま無ければ使わない（近い文・いちばん長い文に置きかえない）。使えないときは今の決まった言葉に戻る。
// 選択肢を選んだだけの短い答え（「みおのほう」「かっこいいから」）は理由の言葉にならないので8字以上、長すぎて読めない文は60字まで。
// 前の話を指す文（「それが〜」「でも〜」）と、本人の言葉の場面と同じ話は出さない（同じ言葉を2回見せない）。
// はじまりの見出しを本人の言葉にする案は、社長が本物の旅で試して「タイトルが変」（10/15）だったのでやめた。
export const KEEP_QUOTE_CHARS = { min: 8, max: 60 };
export function finishWords(input: { keep_quote?: string }, quote: string, utterances: string[], replies: string[] = []) {
  const keepFits = (s: string) =>
    [...normalizeSaid(s)].length >= KEEP_QUOTE_CHARS.min && [...s].length <= KEEP_QUOTE_CHARS.max && !isNonMaterialAnswer(s) && !needsContext(s) && !sameSaying(s, quote);
  // 長い答えをまるごと選んでいたら、その中で条件に合う最初の一文にする（よく話す人ほど答えが長い。一文は本人の言葉のまま）
  const spans = [...ownWords(replies), input.keep_quote ?? ""].map((candidate) => exactSentence(candidate, utterances)).filter((s): s is string => !!s);
  const candidates = spans.flatMap((span) => [span, withoutLink(span), ...sentencesOf(span).map(withoutLink)]);
  return { keep_quote: candidates.find(keepFits) ?? "" };
}

// 振り返った日（日本時間）。おわりの本人の一文に添える（何年かたって見返したとき、いつの自分の言葉か分かるように）。
export const talkedOn = (now = new Date()) => new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);

export function closingText(body: string, closing?: string): string {
  const clean = stripMetaLines(closing ?? "");
  if (clean) return body.includes(clean) ? "" : `${body ? "\n\n" : ""}${clean}`;
  return body ? "" : "話してくれて、ありがとう。この思い出を、このページに結んでおくね。";
}
