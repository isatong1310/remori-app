import type Anthropic from "@anthropic-ai/sdk";
import { addMaterial, materialContext, trustedMaterials, type MaterialBook } from "./material-book";
import { nextQuestion, recordAnswer, questionByKey, questionPurpose, conversationQuestions } from "./question-map";
import { displaySentences, isQuestionSentence } from "./dialogue-audit";
import { conversationReadiness, isNonMaterialAnswer, quoteCandidateSources } from "./turn";

const MARK = /\[\[question:([a-z_]+)\]\]/gu;
export const questionMarks = (text: string) => (text.match(MARK) ?? []).join("");
export const stripQuestionMarks = (text: string) => text.replace(MARK, "");
const PHOTO = /\[\[photo:(\d+)\]\]/gu;

function dialogueText(message: Anthropic.Beta.BetaMessageParam): string {
  if (typeof message.content === "string") return message.content;
  return message.content.flatMap((block) => {
    if (block.type === "text") return [block.text];
    // 道具の結果では、本人の反応だけを読む。処理完了などの合図を本人の言葉にしない。
    if (block.type === "tool_result" && typeof block.content === "string" && block.content.startsWith("【反応】")) return [block.content];
    return [];
  }).join("\n");
}

// 質問の印と、直後の本人の返事だけを結ぶ。AIの推測で返事の意味を分類しない。
export function collectDialogue(book: MaterialBook, history: Anthropic.Beta.BetaMessageParam[], mediaIds: string[] = []): MaterialBook {
  let result = book;
  let question = "";
  let mediaId: string | undefined;
  history.forEach((message, index) => {
    const text = dialogueText(message);
    if (message.role === "assistant") {
      if (text === "[[keep-retry]]") return;
      question = [...text.matchAll(MARK)].at(-1)?.[1] ?? (text.includes("[[keep]]") ? "keep_private" : "");
      const number = [...text.matchAll(PHOTO)].at(-1)?.[1];
      // 印のない相づちで、いま話している場面を失わない。選び直す案内だけは旧場面を切る。
      if (number) mediaId = mediaIds[Number(number) - 1];
      else if (text.includes("[[pick]]")) mediaId = undefined;
      return;
    }
    if (message.role !== "user" || !text.trim() || /^【(?:開始|結ぶ)】/u.test(text)) return;
    // 合ってる・違うの操作文ではなく、そのあとに本人が添えた原文を残す。
    const ownText = text.replace(/^【反応】[^\n]*(?:\n|$)/u, "");
    const chosen = [...ownText.matchAll(PHOTO)].at(-1);
    const answerMedia = chosen ? mediaIds[Number(chosen[1]) - 1] : mediaId;
    if (chosen) mediaId = answerMedia;
    const said = ownText.replace(/\[\[[^\]]+\]\]/gu, "").trim();
    const id = `answer:${index}`;
    if (!result.items.some(item => item.id === id)) {
      if (questionByKey(question)) result = recordAnswer(result, question, said, { mediaId: answerMedia, id });
      else if (said && !isNonMaterialAnswer(said)) {
        result = addMaterial(result, { id, kind: "words", source: "owner", sure: true, text: said, uses: { video: ["quote"], self: [] }, ...(answerMedia ? { mediaId: answerMedia } : {}) });
      }
      if (!said && chosen && answerMedia) {
        // 写真を選ぶだけでも山場の素材になる。選択を感情や字幕の言葉へ変換しない。
        result = addMaterial(result, { id, kind: "peak", source: "owner", sure: true, text: chosen[0], mediaId: answerMedia, uses: { video: ["peak"], self: [] }, ...(questionByKey(question) ? { questionId: question } : {}) });
      }
    }
    question = "";
  });
  // 元の記録は残し、本人が明示して取り消した言葉を次の会話・動画の根拠から外す。
  // 引用候補と同じ訂正判定を使い、素材帳だけに古い聞き間違いが残ることを防ぐ。
  const owner = result.items.filter(item => item.source === "owner");
  const withdrawn = new Set(quoteCandidateSources(owner.map(item => item.text))
    .flatMap((source, index) => source.superseded ? [owner[index].id] : []));
  if (withdrawn.size) result = { ...result, items: result.items.map(item => withdrawn.has(item.id) ? { ...item, retired: true } : item) };
  return result;
}

export type MaterialTurnOptions = { keepDue?: boolean; phase?: "question" | "receive" | "insight" | "finish"; connectionKey?: string; correctionKey?: string; focusKey?: string; openingKey?: string; reviewSpokenReason?: boolean };

// 問いの地図と実際の言葉を人が照合するための参考。語尾で本人の会話を遮断しない。
export function materialQuestionProblems(reply: { content: { type: string; text?: string; name?: string }[] }, options: MaterialTurnOptions): string[] {
  const text = reply.content.filter(block => block.type === "text").map(block => block.text ?? "").join("\n");
  const marks = [...text.matchAll(MARK)].map(match => match[1]);
  const questions = displaySentences(text).filter(isQuestionSentence);
  const asks = questions.length > 0 || text.includes("[[pick]]");
  const problems: string[] = [];
  if (marks.length > 1 || questions.length > 1) problems.push("一回に複数の問いを足している");
  if (marks.some(mark => !questionByKey(mark))) problems.push("使い先のない問いの印を使っている");
  if (asks && !marks.length) problems.push("実際の問いに、役割を示す問いの印がない");
  // 受け止めの途中でも、不明な一語の確認は次の話題を足すこととは分けて監査する。
  const clarifying = options.phase === "receive" && marks.length === 1 && marks[0] === "deepen_detail" && questions.length <= 1 && !text.includes("[[pick]]") && !text.includes("[[choices:");
  if ((asks || marks.length || text.includes("[[choices:")) && options.phase && options.phase !== "question" && !clarifying) problems.push("受け止め・仮説・締めの段階へ新しい問いを足している");
  if ((asks || marks.length) && reply.content.some(block => block.type === "tool_use" && ["propose_insight", "finish_cooking"].includes(block.name ?? ""))) problems.push("質問への返事を待たずに仮説や動画へ進んでいる");
  return problems;
}

export function materialTurnGuide(book: MaterialBook, options: MaterialTurnOptions | boolean = {}): string {
  const opts = typeof options === "boolean" ? { keepDue: options } : options;
  const lines = [materialContext(book), "# この回の素材と問い", "登録の誰と・どこ・いつは聞き直さず、場面の説明と動画の冒頭で使う。保存した台本より今の本人の返事と回の段階を優先する。下の使い先は内部の整理であり、本人に埋めてもらう質問票ではない。"];
  const ready = conversationReadiness(book);
  lines.push(`本人の素材の状態：話している素材=${ready.mediaId ?? "未選択"}、その場面の本人の言葉=${ready.currentSceneWords ? "ある" : "まだない"}、残したい理由の原文=${ready.keepWords ? "ある" : "まだない"}。仮説の候補になる異なる原文=${ready.evidenceCount}。読み取りの場面説明は、本人の出来事や理由の代わりにはならない。`);
  lines.push("この状態は問いの印から整理したもの。別の問いや自発的な話で理由が出ていれば、keepが空でも回答済みとして [[keep-skip:理由は本人の原文で回答済み]] を付け、理由を聞き直さない。単なる『好き』『うん』から理由を補わず、既に話した原文だけを使う。");
  if (opts.reviewSpokenReason) lines.push("7回目の自発的な理由の確認：提案ツールも使えるが、使う義務はない。本人の原文に残す理由がすでに出ていれば、回答済みのkeep-skip印を本文の内部の印に付け、その原文と別の原文で支えられる一案をこの応答でpropose_insightへ渡せる。提案する回に質問は足さない。理由がなければ埋まったふりをせず、必要なら一つだけ聞く。既にある二つの原文でも推測なしにつながりを言えないときだけ、insight_skip_reasonへ検討した原文と不足を記録して省ける。");
  if (opts.phase === "receive") {
    lines.push("この回は受け止めるだけ。本人が話した一つのことに短く返し、質問・選択肢・問いの印は付けない。引用だけの定型文にせず、本人が話していない気持ちは足さない。言葉の意味自体が確かめられない場合だけは、分かったふりで復唱せず、deepen_detailで不明な一語を短く聞き返す。新しい話題は足さない。");
  } else if (opts.phase === "insight") {
    lines.push("この回は新しい質問を増やさず、propose_insight の段階へ。『きみって、もしかして…』と、本人の異なる二つの言葉が支えるつながりだけを自然に確かめる。直前の『特にない』は一問への返事であり、前に話した出来事まで消さない。同じ一言の復唱や『赤い丸が好き→赤い丸が好きなきみ』だけなら仮説にせず、二つの原文を読み返す。それでもつながりが言えない場合だけinsight_skip_reasonへその原文と具体的な不足を記録してfinish_cookingへ。根拠の原文はevidenceへ。足りなければ仮説は出さず、推測で埋めない。問いの印は付けない。");
    lines.push("仮説に使える本人の原文（選択の印だけの項目は除く）。この原文を先に選び、今回の意味から広げない：", JSON.stringify(trustedMaterials(book).filter(item => item.source === "owner" && item.text.replace(/\[\[[^\]]+\]\]/gu, "").trim()).map(({ id, text }) => ({ id, text }))));
  } else if (opts.phase === "finish") {
    lines.push("この回は結ぶ段階。追加の問い・選択肢・問いの印を付けず、本人が確かめた言葉だけを次へ渡す。finish_cooking の案内に従う。");
  } else {
    const availableConnections = opts.connectionKey ? [opts.connectionKey] : [];
    if (!opts.correctionKey && !opts.focusKey && !opts.openingKey && !opts.keepDue) {
      const candidates = conversationQuestions(book, opts.connectionKey);
      lines.push("次の問いは、直前に本人が話した内容と、まだ分からない一か所から選ぶ。下は優先順位ではなく使える地図。空き枠を埋めるために予定変更を探さない。候補を全部聞かず、自然につながる一問だけにする。理由が先に出た場合も提案を急がず、本人が話した出来事のまだ分からないところがあるときだけ確かめる。すでに具体的なら別の深い意味を探しに行かない。", ...candidates.map(questionPurpose));
      lines.push("photoは写真を選んだだけで出来事をまだ聞いていないとき。deepen_detailは本人の語が指すもの・意味が分からないときだけ。tell_someoneは本人が話し始めたこの写真の出来事に、分からない続きがあるとき。clip_momentは選んだ動画で見返したい一瞬を、本人の言葉で特定するとき。deepen_keepは残したい理由をすでに話してくれていて、その理由につながる一瞬だけが曖昧なとき。撮った音の話が出れば、その動画にも入っているかだけを確かめ、聞こえたふりをしない。surprise_selfは本人が普段との比較をすでに話したときだけ。happeningは本人が予定と違う出来事をすでに話したときだけで、予定変更の有無から聞き出さない。");
      lines.push("意味のつながらない語があれば、次の話題よりその一語の確認を優先する。正しそうな別の言葉を先に言い当てない。実際に選んだ問いのキーを[[question:キー]]に入れる。候補が今の話につながらなければ、既に話してくれた出来事の中でまだ分からないつながりに戻る。候補切れや一問への『特にない』を理由に自己理解の確認を省かない。question段階ではfinish_cookingを使わず、未確認の気持ちも埋めない。");
      return lines.join("\n");
    }
    const question = opts.correctionKey ? questionByKey(opts.correctionKey)
      : (opts.focusKey && questionByKey(opts.focusKey)) || (opts.openingKey && questionByKey(opts.openingKey)) || nextQuestion(book, { groups: opts.keepDue ? ["keep"] : undefined, availableConnections });
    const alternative = !opts.correctionKey && !opts.openingKey && !opts.focusKey && question && nextQuestion(book, { groups: opts.keepDue ? ["keep", "deepen"] : ["deepen"], exclude: [question.key], availableConnections });
    if (question) {
      lines.push(opts.correctionKey ? `本人が違うと教えてくれた。${question.key} の地図で、画面に出たどの言葉が違ったか一問だけ聞く。訂正文があればそれを受け取り、もう一度説明させない。空き枠を増やすための問いは足さない。` : `いまの話につながるときの候補は ${question.key}。`, questionPurpose(question));
      if (alternative) lines.push(`最初の候補より今の話に合う場合の候補（両方を続けて聞かない）：${questionPurpose(alternative)}`);
      if (opts.keepDue) lines.push("本人の訂正・質問・拒否への応答が先。理由が自発的に語られていたら候補は聞かず、回答済みの印だけを残す。詰まっている人に理由の問いを押し込まず、写真の具体物へ一度だけ戻る。理由の答えがなくても、他の原文から自己理解を確かめる段階は残す。聞かない場合は [[keep-skip:聞かない具体的な理由]] を付ける。");
      lines.push(`実際に質問した回だけ [[question:${question.key}]] を付ける。別の聞き方なら、その上に示した地図のキーを付ける。今の場面・もの・音と、本人がすでに話した言葉から一つだけ聞く。残したい理由の問いは本人が選んだ場面のまま聞き、回数や未使用の素材を理由に写真を替えない。台本の固定2問や未回答の数を消化するために聞かない。意味をくみ取れない声の言葉は推測せず、上の地図の目的のまま短く聞き返す。`);
    } else {
      lines.push("候補からいま聞く必要のあることはない。本人の質問や訂正には答え、回数を埋める相づちへの返事は要求しない。問い候補がないことを終了条件にせず、既に話した出来事のまだ分からないつながりを優先する。本人が確かめる段階を飛ばさず、この回の段階に従う。理由を聞かない場合はその理由のkeep-skip印を付ける。");
    }
  }
  return lines.join("\n");
}
