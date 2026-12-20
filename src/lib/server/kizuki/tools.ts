import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

// たとえ話でREMORIが使う道具。入力はモデルの出力なので、必ずzodと steps.ts の確かめを通してから使う。
// DBにもAIにもふれないので server-only を付けない（テストから直接読む）。

export const NextStepInput = z.object({
  to: z.enum(["bridge", "both", "choice"]),
  heard: z.string().max(80),
});

export const OfferInput = z.object({
  sides: z.array(z.string().max(40)).length(2),
  question: z.string().max(120),
  matches_pair: z.enum(["same", "reversed", "neither"]),
});

export const TALK_TOOLS = [
  {
    name: "next_step",
    description:
      "たとえ話の次の段へ進む。発言と同じ返事の中で呼び、発言は新しい段の最初の問いにする。呼ぶと、本人の次の返事がこの道具の結果として返ってくる。",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        to: { type: "string", enum: ["bridge", "both", "choice"], description: "進む先の段。bridge＝じぶんへ、both＝ふたつとも、choice＝問いを持っていく" },
        heard: { type: "string", description: "いまの段で本人が言った、いちばん大事な一言（本人の言葉そのまま・40字まで）。なければ空文字" },
      },
      required: ["to", "heard"],
      additionalProperties: false,
    },
  },
  {
    name: "offer_question",
    description:
      "4つめの段で、本人が次の思い出に持っていく問いを1つ見せる。本人は「この問いを持っていく」「自分の言葉にする」「今回はいい」から選ぶ。呼んだら、このたとえ話は終わる。",
    strict: true,
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        sides: {
          type: "array",
          items: { type: "string" },
          description: "問いの2つの言葉（それぞれ2〜20字）。本人が会話で言った言葉（本人がうなずいたREMORIの言い方でもよい）。少なくとも片方は本人の言葉",
        },
        question: {
          type: "string",
          description: "「AとB、どっちを大事にしたい？」の形の問い（70字以内・？で終える）。2つの言葉をそのまま入れる。べき・正しい・ほうがいい は使わない",
        },
        matches_pair: {
          type: "string",
          enum: ["same", "reversed", "neither"],
          description: "材料の「形」の重なりやすい2つとの対応。sides の1つ目が形の1つ目、2つ目が形の2つ目に当たるなら same、逆なら reversed、どちらとも言えなければ neither（あとで同じ形の問いの答えをくらべるため）",
        },
      },
      required: ["sides", "question", "matches_pair"],
      additionalProperties: false,
    },
  },
] satisfies Anthropic.Beta.BetaTool[];
