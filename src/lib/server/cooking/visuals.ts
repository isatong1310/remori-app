import type Anthropic from "@anthropic-ai/sdk";
import { normalizeSaid } from "./signals";
import { TRIP_COLOR_KEYS, TRIP_COLORS, type TripColor } from "./colors";
import { outsideQuotes, ownSentences, photoReplies } from "./turn";

// 話した内容を、動画の中で言葉以外でも見せるための材料（社長 10/15「話した内容がテキスト以外でも現れるといい」
// 「色とかが指定されたり、何か使えそうな概念があればそれも動画に組み込めるといい」）。見せ方は video/ が決める。

// この旅の色：本人が会話で色を言ったときだけ（AIが選び、本人の言葉にその色の言葉があるかをここで確かめる）。色の言葉は colors.ts、色の値は video/src/theme.ts。
export { TRIP_COLORS, TRIP_COLOR_KEYS };
export type { TripColor };
// 打ち消し（「水色には見えなかった」「見えなかった水色」「水色じゃない」）と、人から聞いた言葉（「友達は水色がきれいと言っていた」「って言われた」）。
// 本人の「と思った」は本人の気持ちなので数える
const NEGATION = /な(?:かった|い|く)|じゃな|ではな|ません/u;
const HEARD = /(?:って|と)(?:言|い(?:って|われ|う|わ)|聞)/u;
// 本人が、自分の言葉で、打ち消さずに言った色の言葉（10/18 Codexの見直し）：本人の一文（伝聞・引用の途中の文は除く）の、
// かっこ（人の言葉）の外にある色の言葉で、その文のどこにも打ち消しも「〜と言っていた」もないときだけ。
// 迷う文は使わない（「見えなかったけど、ところどころ水色だった」も使わない。演出が付かないだけで、まちがった色は出ない）。
// 色ではない言葉（「面白い」の「白い」）は除く
function affirmedColorWord(color: TripColor, replies: string[]): string | undefined {
  for (const reply of replies) {
    for (const sentence of ownSentences(reply)) {
      const text = outsideQuotes(sentence).replace(/面白/g, "　");
      if (NEGATION.test(text) || HEARD.test(text)) continue;
      const word = TRIP_COLORS[color].find((w) => text.includes(w));
      if (word) return word;
    }
  }
  return undefined;
}

// 素材と演出（10/18 社長「色に関してはあくまで一つの例で…抽象的な概念だけを覚えて応用をしてほしい」）：
// 会話からくみ取った素材（感覚・気持ち・口ぐせやノリ・時間・動き・ちがい など）を、AIがその旅ごとに、動画の小さな部品の組み合わせで見せる。
// 素材ごとの決まった演出は作らない（どう見せるかはAIが決める・persona.ts）。ここで確かめるのは「本人がその写真について本当に言ったことか」だけ：
// - words（素材のもとの本人の言葉）：その写真に向けた本人の返事（迷う写真は除く・turn.ts の photoReplies）の、本人の一文のかっこの外にそのままある。無ければその演出ごと使わない
// - color（その色だけ残す・video/src/RememberedColor.tsx）：写真の場面だけ。本人がその写真で打ち消さずに言った色の言葉があるときだけ。1本に2場面まで。光は重ねない
// - word（目立たせる言葉）：words の中の言葉だけ。echo（くり返し）は1本に1つまで
// - remori_line（REMORIのひとこと）：20字まで。「」の中は本人の言葉そのまま。山場の場面では使わない。1本に1つまで。重い話・楽しんでいたしるしがない・本人が言っていない事実（回数など）は使わない（lineFits）
// - 1本に3つまで・1場面に1つまで（多すぎると、どれも目にとまらない）。迷うものは使わない（ふつうの場面になるだけ）
export const TOUCHES_MAX = 3;
export const COLOR_SCENES_MAX = 2;
const REMORI_LINE_MAX = 20;

type TouchInput = {
  media: number; material: string; words: string; color?: string; pace?: string; light?: string;
  word?: string; word_style?: string; remori_line?: string; remori_mood?: string;
};
export type Touch = {
  media_id: string; material: string; words: string; color: TripColor | null; color_word: string | null; pace: "slow" | "quick" | null;
  light: "warm" | "cool" | "sparkle" | null; word: string | null; word_style: "big" | "beat" | "soft" | "echo" | null;
  remori_line: string | null; remori_mood: "happy" | "nod" | "think" | "remember" | "cherish" | null;
};
const pick = <T extends string>(value: string | undefined, allowed: readonly T[]): T | null => (allowed.find((v) => v === value) ?? null);

// REMORIのひとことの確かめ（10/18 Codexの見直し：「」の外も、本人が言っていないことを言わない・本人を傷つけない・決めつけない）
// - 重い話（つらい・悲しい・病気・別れ…）が会話のどこかにあれば、ひとことは出さない。顔の「うれしい」も使わない
// - その写真の本人の返事に、本人が楽しんだしるし（笑った・ウケた・楽しかった・最高…）があり、いやだったしるし（笑われた・恥ずかしい・帰りたかった…）がないときだけ
// - 本人の言葉の引用「」だけ。外側に短い言葉でも足さない（1102_07）。
const HEAVY = /つら|辛かった|悲し|泣い|泣き|怖かった|不安|しんど|最悪|ケンカ|喧嘩|別れ|病気|病院|入院|亡くな|葬式|最後かもしれない|ごめん/u;
const ENJOYED = /笑った|笑えた|笑って|笑い|爆笑|ウケ|うけた|楽しかった|楽しい|楽しんだ|おもしろ|面白かった|最高|ふざけ|はしゃ|盛り上が/u;
const DISLIKED = /笑われ|いじられ|からかわれ|恥ずかし|帰りたかった|嫌だった|いやだった|気まず|むかつ|怒|苦痛|疲れた|つまらな/u;
// 本人が打ち消さずに言ったまとまり（文に打ち消し・「〜と言っていた」がなく、まとまりに比べる言い方がない）。
// ひとことの引用と「楽しんだしるし」は、ここからだけ取る（「楽しかったわけではない」の「楽しかった」を使わない・Codexの見直し3回目）
const affirmedClauses = (sentences: string[]) =>
  sentences.filter((s) => !NEGATION.test(s) && !HEARD.test(s)).flatMap((s) => s.split(/[、,]/u)).filter((c) => !CONTRAST.test(c));
// その写真で、本人が楽しさを打ち消した（「楽しかったわけではない」）か。打ち消していたら、ひとこともうれしい顔も使わない（迷うので）
const joyDenied = (sentences: string[]) => sentences.some((s) => NEGATION.test(s) && ENJOYED.test(s));
function lineFits(line: string, replies: string[], sentences: string[], heavyTrip: boolean): boolean {
  const clauses = affirmedClauses(sentences);
  if (heavyTrip || replies.some((r) => HEAVY.test(r) || DISLIKED.test(r)) || joyDenied(sentences) || !clauses.some((c) => ENJOYED.test(c))) return false;
  const quoted = [...line.matchAll(/「([^」]+)」/gu)].map((m) => normalizeSaid(m[1]));
  const own = clauses.map((c) => normalizeSaid(c));
  if (!quoted.length || !quoted.every((q) => own.some((s) => s.includes(q)))) return false;
  // 引用の外に短い文を許すだけでも、新しい場所や気持ちが入る。相づちは顔と動きへ任せる。
  return normalizeSaid(outsideQuotes(line)).length === 0;
}

// 素材のもとの言葉は、本人の一文を読点で区切ったまとまりと丸ごと同じで、そのまとまりに打ち消し・「〜と言っていた」・
// 比べる言い方（どころか・というより・より・じゃなくて・のに・けど）がないときだけ（「楽しいどころか苦痛だった」の「楽しい」を使わない・Codexの見直し）
const CONTRAST = /どころか|というより|っていうより|より|じゃなく|ではなく|のに|けど|けれど|とは/u;
function groundedClause(words: string, sentences: string[]): boolean {
  const target = normalizeSaid(words);
  if ([...target].length < 2) return false;
  return sentences.some((sentence) =>
    !NEGATION.test(sentence) && !HEARD.test(sentence) &&
    sentence.split(/[、,]/u).some((clause) => normalizeSaid(clause) === target && !CONTRAST.test(clause)));
}

function finishTouches<T extends { id: string; kind?: string }>(
  input: TouchInput[], media: T[], words: ReturnType<typeof photoReplies>, peakMedia?: number, heavyTrip = false,
): Touch[] {
  const used = new Set<string>();
  let colors = 0;
  let echoes = 0;
  let lines = 0;
  const out: Touch[] = [];
  for (const t of input) {
    const target = media[t.media - 1];
    if (!target || used.has(target.id) || out.length >= TOUCHES_MAX) continue;
    const replies = words.said.get(t.media) ?? [];
    const sentences = replies.flatMap(ownSentences).map(outsideQuotes);
    const ground = normalizeSaid(t.words ?? "");
    if (!groundedClause(t.words ?? "", sentences)) continue;
    const photo = target.kind === "photo";
    const colorKey = photo && colors < COLOR_SCENES_MAX ? TRIP_COLOR_KEYS.find((k) => k === t.color) : undefined;
    const colorWord = colorKey ? affirmedColorWord(colorKey, replies) : undefined;
    const wordOk = !!t.word && [...normalizeSaid(t.word)].length >= 1 && [...t.word].length <= 12 && ground.includes(normalizeSaid(t.word));
    let style = wordOk ? pick(t.word_style, ["big", "beat", "soft", "echo"] as const) ?? "big" : null;
    if (style === "echo" && echoes >= 1) style = "big";
    const lineOk = !!t.remori_line && lines < 1 && t.media !== peakMedia && [...t.remori_line].length <= REMORI_LINE_MAX
      && lineFits(t.remori_line, replies, sentences, heavyTrip);
    const mood = pick(t.remori_mood, ["happy", "nod", "think", "remember", "cherish"] as const);
    const touch: Touch = {
      media_id: target.id,
      material: (t.material ?? "").slice(0, 20),
      words: t.words,
      color: colorWord ? colorKey! : null,
      color_word: colorWord ?? null,
      pace: photo ? pick(t.pace, ["slow", "quick"] as const) : null,
      // 色を残す場面には光を重ねない（残った色が目にとまらなくなる・10/18 通し確認の動画で見た）
      light: colorWord ? null : pick(t.light, ["warm", "cool", "sparkle"] as const),
      word: wordOk ? t.word! : null,
      word_style: style,
      remori_line: lineOk ? t.remori_line! : null,
      // うれしい顔は、本人が打ち消さずに楽しんだと言った場面だけ（重い話の旅・いやだった場面・「楽しかったわけではない」には使わない）
      remori_mood: mood === "happy" && (heavyTrip || replies.some((r) => HEAVY.test(r) || DISLIKED.test(r)) || joyDenied(sentences) || !affirmedClauses(sentences).some((c) => ENJOYED.test(c))) ? null : mood,
    };
    if (!touch.color && !touch.pace && !touch.light && !touch.word && !touch.remori_line && !touch.remori_mood) continue;
    used.add(target.id);
    if (touch.color) colors++;
    if (touch.word_style === "echo") echoes++;
    if (touch.remori_line) lines++;
    out.push(touch);
  }
  return out;
}

// 話に出たもの（小さな絵で見せる）。AIが、本人が話した場面と結びつけて最大3つ選ぶ。
export const MOTIFS = ["river", "sea", "mountain", "forest", "fire", "star", "sunset", "rain", "snow", "flower", "car", "train", "plane", "food", "music", "photo", "onsen", "city", "animal", "laugh"] as const;
export type Motif = (typeof MOTIFS)[number];
export const MOTIF_NAMES: Record<Motif, string> = {
  river: "川", sea: "海", mountain: "山", forest: "森", fire: "火・焚き火", star: "星", sunset: "夕日", rain: "雨", snow: "雪", flower: "花",
  car: "車・ドライブ", train: "電車", plane: "飛行機", food: "食べもの", music: "音楽・曲", photo: "写真を撮る・見せ合う", onsen: "温泉", city: "街", animal: "動物", laugh: "笑い",
};

// 話に出たものを、本人が言ったかどうか確かめる言葉（色と同じく、AIが選んでも本人の言葉に無ければ出さない）。
// 写真メモ（AIが写真を見て書いたもの）だけにあるものを、本人が話したことにしないため。
export const MOTIF_WORDS: Record<Motif, readonly string[]> = {
  river: ["川", "河原", "渓流", "せせらぎ"],
  sea: ["海", "浜", "ビーチ", "波"],
  mountain: ["山", "峠", "登山", "頂上"],
  forest: ["森", "林", "木々"],
  fire: ["火", "たき火", "キャンプファイヤー"],
  star: ["星", "天の川"],
  sunset: ["夕日", "夕陽", "夕焼け", "日没"],
  rain: ["雨"],
  snow: ["雪"],
  flower: ["花", "桜", "ひまわり", "あじさい", "コスモス"],
  car: ["車", "ドライブ", "運転", "追い越"],
  train: ["電車", "列車", "新幹線", "鉄道"],
  plane: ["飛行機", "空港", "フライト"],
  food: ["食べ", "食事", "ご飯", "ごはん", "焼肉", "料理", "ランチ", "ディナー", "おいし", "美味", "ラーメン", "寿司", "カフェ", "コーヒー", "スイーツ"],
  music: ["曲", "音楽", "歌", "ライブ", "BGM", "プレイリスト"],
  photo: ["写真", "撮っ", "撮り", "撮る", "カメラ"],
  onsen: ["温泉", "露天", "風呂", "サウナ"],
  city: ["街", "都会", "ビル", "商店街"],
  animal: ["犬", "猫", "鹿", "動物", "鳥", "うさぎ"],
  laugh: ["笑", "ウケ", "爆笑", "ふざけ"],
};

const textOf = (content: Anthropic.Beta.BetaMessageParam["content"]) =>
  typeof content === "string" ? content : content.map((b) => (b.type === "text" ? b.text : b.type === "tool_result" && typeof b.content === "string" ? b.content : "")).join("\n");

// 会話で話した写真：REMORIが見せて本人が言葉で答えたもの、本人がさわって選んだもの（決まった計算。AIに決めさせない）。
export function talkedMedia<T extends { id: string }>(history: Anthropic.Beta.BetaMessageParam[], media: T[]): string[] {
  const ids = new Set<string>();
  history.forEach((message, i) => {
    const text = textOf(message.content);
    const shown = [...text.matchAll(/\[\[photo:(\d+)\]\]/g)].map((m) => media[Number(m[1]) - 1]?.id).filter((id): id is string => !!id);
    if (message.role === "user") shown.forEach((id) => ids.add(id));
    if (message.role === "assistant" && shown.length) {
      const reply = history[i + 1];
      const words = reply?.role === "user" ? textOf(reply.content).replace(/\[\[photo:\d+\]\]/g, "").trim() : "";
      if (words && !words.startsWith("【")) shown.forEach((id) => ids.add(id));
    }
  });
  return media.filter((m) => ids.has(m.id)).map((m) => m.id);
}

export function finishVisuals<T extends { id: string; kind?: string }>(
  input: { trip_color?: string; motifs?: { media: number; motif: string }[]; touches?: TouchInput[]; peak_media?: number },
  media: T[],
  history: Anthropic.Beta.BetaMessageParam[],
  utterances: string[],
  memos: (string | undefined)[] = [],
  sceneOrder: string[] = [],
) {
  const said = normalizeSaid(utterances.join(""));
  const color = TRIP_COLOR_KEYS.find((key) => key === input.trip_color);
  const trip_color = color && affirmedColorWord(color, utterances) ? color : null;
  const peakId = input.peak_media ? media[input.peak_media - 1]?.id : undefined;
  const peakIndex = peakId ? sceneOrder.indexOf(peakId) : -1;
  const beforePeak = peakIndex > 0 ? sceneOrder[peakIndex - 1] : undefined;
  // 一言の重複を整理する前に、山場直前の演出を外す。外した演出のためだけに同じ一文を残さない。
  const touches = finishTouches(input.touches ?? [], media, photoReplies(history, memos), input.peak_media, utterances.some((u) => HEAVY.test(u)))
    .filter((t) => t.media_id !== beforePeak)
    .map((t) => t.media_id === peakId && t.pace === "quick" ? { ...t, pace: null } : t)
    .filter((t) => t.color || t.pace || t.light || t.word || t.remori_line || t.remori_mood);
  // 動画の係（video/plan.mjs）は、覚えている色を color_scenes で受け取る
  const color_scenes = touches.flatMap((t) => (t.color ? [{ media_id: t.media_id, color: t.color, word: t.color_word }] : []));
  const seen = new Set<string>();
  const motifs = (input.motifs ?? []).flatMap((m) => {
    const target = media[m.media - 1];
    if (!target || !MOTIFS.includes(m.motif as Motif) || seen.has(m.motif)) return [];
    if (!MOTIF_WORDS[m.motif as Motif].some((word) => said.includes(normalizeSaid(word)))) return [];
    seen.add(m.motif);
    return [{ media_id: target.id, motif: m.motif as Motif }];
  }).slice(0, 3);
  return { trip_color, motifs, touches, color_scenes, talked_media_ids: talkedMedia(history, media) };
}
