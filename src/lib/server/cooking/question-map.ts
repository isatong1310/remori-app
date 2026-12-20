import { addMaterial, filledMaterialUses, trustedMaterials, type MaterialBook, type MaterialKind, type SelfAxis, type VideoSlot } from "./material-book";
import { conversationReadiness, isNonMaterialAnswer } from "./turn";

export type QuestionGroup = "opening" | "question" | "keep" | "deepen" | "connection";
export type MappedQuestion = {
  key: string;
  family: string;
  group: QuestionGroup;
  text: string;
  kind: MaterialKind;
  // ①この答えを動画のどこで使うか、②どの自己理解に使うか、③なぜ答えやすいか。
  videoSlot: VideoSlot | null;
  axis: SelfAxis | null;
  ease: string;
  requiresScene?: boolean;
};

export const OPENINGS: MappedQuestion[] = [
  { key: "photo", family: "photo", group: "opening", text: "写真を1枚見せて、このとき何をしていたか一つ聞く。すでに行動を話していたら聞き直さない", kind: "scene", videoSlot: "scene", axis: null, ease: "見ている1枚の中のことだけで答えられる。撮る前後の区別を無理に求めない" },
  { key: "feeling", family: "feeling", group: "opening", text: "選んだ写真の中で、撮りながら思わず声が出た1枚を選んでもらう（なければ別の1枚でよい）", kind: "peak", videoSlot: "peak", axis: "temperature", ease: "具体的な写真をさわって選べる。気持ちの名前を求めない" },
  { key: "people", family: "people", group: "opening", text: "登録の一緒にいた人を話に使い、この写真を撮ったとき自分は何をしていたかを聞く。ひとりなら自分で選んだ動きを聞く", kind: "scene", videoSlot: "scene", axis: "role", ease: "誰と行ったかは聞き直さず、その場の自分の動き1つにしぼる" },
  { key: "pick", family: "photo", group: "opening", text: "いちばん残したい1枚を、[[pick]] で選んでもらう", kind: "peak", videoSlot: "peak", axis: "valued", ease: "写真をさわるだけでも答えられる" },
  { key: "unseen", family: "scene", group: "opening", text: "写真を1枚見せて、シャッターの前後に撮れなかった出来事があったかを聞く", kind: "scene", videoSlot: "scene", axis: null, ease: "見ている写真の前後に限定し、なかったとも答えられる" },
];

export const QUESTIONS: MappedQuestion[] = [
  { key: "stop_time", family: "moment", group: "question", text: "選んだ場面で、もう少し続いてほしかったことを1つ聞く", kind: "peak", videoSlot: "peak", axis: "valued", ease: "選んだ1場面の中の出来事だけを聞く", requiresScene: true },
  { key: "happening", family: "self", group: "question", text: "この場面で予定が変わったことがあれば、そのあと自分がしたことを聞く", kind: "contrast", videoSlot: "contrast", axis: "unplanned", ease: "予定が変わった場面と、その次の行動だけ。なかったでもよい", requiresScene: true },
  { key: "expectation", family: "self", group: "question", text: "この写真の場所に着く前、何をするつもりだったか。実際にはどうしたかを一つずつ聞く", kind: "contrast", videoSlot: "contrast", axis: "unplanned", ease: "同じ場所の前とあとという具体的な二つの行動を比べる", requiresScene: true },
  { key: "companion_side", family: "people", group: "question", text: "話に出た相手がその場でしたことを1つ拾い、そのとき自分が何をしたか聞く。ひとりなら自分で決めた行動を聞く", kind: "scene", videoSlot: "scene", axis: "role", ease: "相手の関係を写真から決めず、本人が話した行動にしぼる", requiresScene: true },
  { key: "way_home", family: "after", group: "question", text: "本人が場面を離れた話をしたとき、そのあとどうしたか一つ聞く。気持ちの二択を先に置かない", kind: "change", videoSlot: "quote", axis: "after", ease: "帰宅したと決めず、本人が話した出来事の続きで答えられる", requiresScene: true },
  { key: "tell_someone", family: "moment", group: "question", text: "本人が写真にまつわる出来事を話し始めたら、まだ分からない続きだけを一つ聞く。誰かに見せる想定や説明文の作文を求めない", kind: "words", videoSlot: "quote", axis: "valued", ease: "本人が持ち出した写真1枚の出来事を、そのまま話せる", requiresScene: true },
  { key: "clip_moment", family: "moment", group: "question", text: "選んだ動画で、もう一度見たいのはどの動き・一瞬か聞く。本人が話したことと確かな読み取りだけを手がかりにし、秒数や演出の指定は求めない", kind: "scene", videoSlot: "scene", axis: "valued", ease: "いま見ている短い動画の中の一瞬だけを、動きの言葉で答えられる", requiresScene: true },
  { key: "surprise_self", family: "self", group: "question", text: "本人がいつもとの違いや同じところを話したとき、その比較の分からないところを一つ聞く。普通の出来事から習慣や性格を探しに行かない", kind: "change", videoSlot: "quote", axis: "role", ease: "本人がすでに話した二つの具体的な行動だけを比べる", requiresScene: true },
  { key: "back_to_daily", family: "after", group: "question", text: "その場面で自分がしたことを、最近の毎日でもしたことがあるか聞く", kind: "change", videoSlot: null, axis: "after", ease: "学校や仕事を仮定せず、本人が話した一つの行動から聞く", requiresScene: true },
  { key: "keep_feeling", family: "after", group: "question", text: "話に出た行動のうち、またしてみたいことを1つ聞く", kind: "keep", videoSlot: "ending", axis: "valued", ease: "話した行動から選ぶだけでもよく、抽象的な価値観を聞かない", requiresScene: true },
];

export const KEEP_PROBES: MappedQuestion[] = [
  { key: "keep_private", family: "keep", group: "keep", text: "本人が話したこの場面で、覚えておきたいことを一つ聞く。編集の順番や大切な理由の説明は求めない", kind: "keep", videoSlot: "ending", axis: "valued", ease: "本人が選んだ写真の具体的な出来事から聞く。すでに話した理由で十分", requiresScene: true },
  { key: "keep_future", family: "keep", group: "keep", text: "この写真をまた見たとき、思い出したいことを一つ聞く。未来の自分へのメッセージを作らせない", kind: "keep", videoSlot: "ending", axis: "valued", ease: "遠い未来や人生を考えず、いま話した写真1枚のことで答えられる", requiresScene: true },
  { key: "keep_one", family: "keep", group: "keep", text: "この場面で本人が話した複数の出来事から、覚えておきたいことを一つ聞く。写真の選び直しや理由の説明を重ねない", kind: "keep", videoSlot: "ending", axis: "valued", ease: "写真が消える仮定をせず、本人が話した出来事の中から答えられる", requiresScene: true },
  { key: "keep_unseen", family: "keep", group: "keep", text: "本人が写真に写らなかった声や出来事を話したとき、その中で覚えておきたいことを聞く。まだ話していない音を探させない", kind: "keep", videoSlot: "ending", axis: "valued", ease: "本人が話した1枚の外の音や出来事にしぼる。なかったでもよい", requiresScene: true },
];

export const DEEPEN_PROBES: MappedQuestion[] = [
  { key: "deepen_detail", family: "scene", group: "deepen", text: "本人が使った言葉をそのまま拾い、この場面のどの動き・もののことか聞く", kind: "scene", videoSlot: "scene", axis: null, ease: "白紙の『なぜ』を避け、本人の言葉と具体物を結ぶ", requiresScene: true },
  { key: "deepen_keep", family: "keep", group: "deepen", text: "残したいと言った出来事の中で、どの一瞬をもう一度見たいか聞く", kind: "keep", videoSlot: "ending", axis: "valued", ease: "大切な理由を抽象的に問わず、一瞬を選んでもらう", requiresScene: true },
  { key: "deepen_now", family: "after", group: "deepen", text: "その場でしたことを最近できた場面があるか、一つだけ聞く", kind: "change", videoSlot: null, axis: "after", ease: "今の暮らしを決めつけず、本人の具体的行動から聞く", requiresScene: true },
  { key: "speech_words", family: "scene", group: "deepen", text: "ここ、なんて言ってるか聞き取れなかった。字幕にする言葉を教えて", kind: "sound", videoSlot: "sound", axis: null, ease: "聞こえないことを明示し、特定の動画区間の言葉だけを確かめる", requiresScene: true },
];

// 前の思い出への問いも、その場の一つの行動が自己理解に戻るようにする。
export const CONNECTION_PROBES: MappedQuestion[] = [
  { key: "carried_question", family: "after", group: "connection", text: "本人が持ってきた問いを、今回話した具体的な場面につながるときだけ原文で聞く", kind: "change", videoSlot: null, axis: "after", ease: "自分で選んだ問いへ同じ形で答え、前の回答との違いを見返せる", requiresScene: true },
  { key: "connection_scene", family: "scene", group: "connection", text: "前に確かめた本人の言葉に近い行動が、今回の具体的な場面にもあったか聞く", kind: "change", videoSlot: null, axis: "valued", ease: "前回の仮説を断定せず、今回の一場面だけを聞く", requiresScene: true },
  { key: "revisit_callback", family: "after", group: "connection", text: "動画を見返して本人が確かめた言葉と、今回の場面がつながったときだけ、その場の行動を聞く", kind: "change", videoSlot: null, axis: "after", ease: "見返した本人の原文を手がかりに、今回の具体的な行動一つを聞く", requiresScene: true },
];

export const QUESTION_MAP: readonly MappedQuestion[] = [...OPENINGS, ...QUESTIONS, ...KEEP_PROBES, ...DEEPEN_PROBES, ...CONNECTION_PROBES];
export const questionByKey = (key: string): MappedQuestion | undefined => QUESTION_MAP.find((q) => q.key === key);

export function questionMapErrors(questions: readonly MappedQuestion[] = QUESTION_MAP): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const q of questions) {
    if (seen.has(q.key)) errors.push(`${q.key}: 重複`);
    seen.add(q.key);
    if (!q.videoSlot && !q.axis) errors.push(`${q.key}: 動画と自己理解の使い先がない`);
    if (!q.ease?.trim()) errors.push(`${q.key}: 答えやすさがない`);
    if (["who", "where", "when", "title"].includes(q.kind)) errors.push(`${q.key}: 登録の聞き直し`);
  }
  return errors;
}

export function nextQuestion(book: MaterialBook, options: { groups?: QuestionGroup[]; exclude?: string[]; mediaId?: string; availableConnections?: string[] } = {}): MappedQuestion | null {
  const uses = filledMaterialUses(book);
  const certain = trustedMaterials(book);
  const hasScene = certain.some((item) => item.kind === "scene" || item.kind === "peak" || !!item.mediaId);
  const excluded = new Set([...book.askedQuestionIds, ...(options.exclude ?? [])]);
  const candidates = QUESTION_MAP.filter((q) => {
    if (excluded.has(q.key) || (options.groups && !options.groups.includes(q.group))) return false;
    if (q.requiresScene && !hasScene) return false;
    // 前の言葉が渡されていないのに、前回とのつながりがあるように聞かない。
    if (q.group === "connection" && !options.availableConnections?.includes(q.key)) return false;
    // 区間付きの音声確認は既存の言葉確認画面だけで行う。対話で同じ声をもう一度聞かない。
    if (q.key === "speech_words") return false;
    return (q.videoSlot && !uses.video.includes(q.videoSlot)) || (q.axis && !uses.self.includes(q.axis));
  });
  const score = (q: MappedQuestion) => Number(!!q.videoSlot && !uses.video.includes(q.videoSlot)) * 2 + Number(!!q.axis && !uses.self.includes(q.axis));
  candidates.sort((a, b) => score(b) - score(a));
  return candidates[0] ?? null;
}

// 空き枠の点数だけでは、全員の2問目がhappeningになる。次の問いは本人の直前の話から選ぶ。
// ここでは意味を語句判定で決めず、写真選択だけか・本人の言葉があるかという記録の形で候補を絞る。
export function conversationQuestions(book: MaterialBook, connectionKey?: string): MappedQuestion[] {
  const ready = conversationReadiness(book);
  const currentMedia = trustedMaterials(book).filter(item => item.source === "owner" && item.mediaId).at(-1)?.mediaId;
  const clip = currentMedia ? book.reading?.clips[currentMedia] : undefined;
  const keys = clip ? ["clip_moment", "deepen_detail", "tell_someone", "surprise_self"]
    : ready.keepWords && ready.sceneWords ? ["deepen_keep", "surprise_self", "deepen_detail", "tell_someone"]
    : ready.sceneWords ? ["deepen_detail", "tell_someone", "surprise_self", "happening"] : ["photo", "tell_someone"];
  if (connectionKey && questionByKey(connectionKey)?.group === "connection") keys.unshift(connectionKey);
  return keys.filter(key => !book.askedQuestionIds.includes(key)).map(key => questionByKey(key)!).slice(0, 4);
}

export function recordAnswer(book: MaterialBook, questionKey: string, text: string, options: { mediaId?: string; sure?: boolean; id?: string } = {}): MaterialBook {
  const q = questionByKey(questionKey);
  if (!q) return book;
  // 問いを使った記録と、答えから埋まる枠は分ける。詰まった答えを「材料あり」にしない。
  const asked = { ...book, askedQuestionIds: [...new Set([...book.askedQuestionIds, q.key])] };
  const answer = text.replace(/\[\[(?:photo:\d+|pick)\]\]/g, "").trim();
  if (!answer || isNonMaterialAnswer(answer)) return asked;
  return addMaterial(asked, {
    id: options.id ?? `answer:${q.key}:${book.items.length}`, kind: q.kind, source: "owner", sure: options.sure !== false, text: answer,
    uses: { video: q.videoSlot ? [q.videoSlot] : [], self: q.axis ? [q.axis] : [] },
    questionId: q.key, ...(options.mediaId ? { mediaId: options.mediaId } : {}),
  });
}

export function questionPurpose(q: MappedQuestion): string {
  return `問いの地図 ${q.key}: 動画=${q.videoSlot ?? "なし"}、自己理解=${q.axis ?? "なし"}。答えやすさ=${q.ease}。聞き方=${q.text}`;
}
