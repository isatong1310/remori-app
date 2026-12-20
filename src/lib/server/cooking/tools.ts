import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { MOTIF_NAMES, MOTIFS, TRIP_COLOR_KEYS, TRIP_COLORS } from "./visuals";

// 振り返り（対話）でREMORIが使う道具。入力はモデルの出力なので、必ずzodで検証してから使う。

export const ProposeInsightInput = z.object({
  label: z.string().min(1).max(20),
  sentence: z.string().min(1).max(120),
  inner: z.string().min(1).max(160),
  // 根拠は画面の文章と分ける。旧応答は本文中の引用で検査できるため任意。
  evidence: z.object({ sentence: z.string().min(1).max(1000), inner: z.string().min(1).max(1000) }).optional(),
});

export const FinishCookingInput = z.object({
  // 仮説を確かめる段階で、原文を読んでもつながりを言えない場合だけ。本人へは表示しない。
  insight_skip_reason: z.object({ explanation: z.string().min(12).max(300), evidence: z.array(z.string().min(1).max(1000)).length(2) }).nullable().optional(),
  // 壊れたAI編集でも会話を止めない。editing.tsで検査し、既定の編集へ戻す。
  editing: z.unknown().optional(),
  title: z.string().min(1).max(40),
  scenes: z
    // beat（語りの背骨・第3版 10/18）は古い会話の再開では来ないことがあるので、なければ「場面」
    .array(z.object({ media: z.number().int().min(1), caption: z.string().max(40), beat: z.enum(["before", "moment", "turn"]).optional() }))
    .min(1)
    .max(12),
  quote: z.string().max(120),
  // 山場（2026-10-15）。古い会話の再開などで来ないこともあるので、なければ山場なしで作る。
  peak_media: z.number().int().min(1).optional(),
  // 本人の根拠がなく仮説を出せなかった場合は、空のまま動画へ進む。
  insight_label: z.string().max(20),
  insight_sentence: z.string().max(120),
  // 締めの言葉（2026-10-15）。発言の本文に書かずに道具だけを呼んでも、本人に最後の言葉が届くように道具の中で受け取る。
  closing: z.string().max(200).optional(),
  // 動画のおわりに出す本人の一文（2026-10-15）。サーバーで本人の発言とそのまま照合し、合わなければ使わない。
  keep_quote: z.string().max(120).optional(),
  // 話した内容を言葉以外で見せる材料（2026-10-15）。サーバーで確かめてから使う（visuals.ts）。
  trip_color: z.string().max(20).optional(),
  motifs: z.array(z.object({ media: z.number().int().min(1), motif: z.string().max(20) })).max(5).optional(),
  // 素材と演出（2026-10-18 社長「抽象的な概念だけを覚えて応用をしてほしい」）：会話からくみ取った素材を、動画の小さな部品の組み合わせで見せる。
  // サーバーで、本人がその写真について本当に言ったことか確かめてから使う（visuals.ts の finishTouches）。空文字＝その部品は使わない
  touches: z
    .array(
      z.object({
        media: z.number().int().min(1),
        material: z.string().max(20),
        words: z.string().max(40),
        color: z.string().max(20).optional(),
        pace: z.enum(["", "slow", "quick"]).optional(),
        light: z.enum(["", "warm", "cool", "sparkle"]).optional(),
        word: z.string().max(12).optional(),
        word_style: z.enum(["", "big", "beat", "soft", "echo"]).optional(),
        remori_line: z.string().max(30).optional(),
        remori_mood: z.enum(["", "happy", "nod", "think", "remember", "cherish"]).optional(),
      }),
    )
    .max(5)
    .optional(),
});

export const COOKING_TOOLS = [
  {
    name: "propose_insight",
    description:
      "会話の材料から「この思い出のあなた」の仮説を本人に見せる。呼び出すと会話が止まり、本人が「合ってる／ちょっと違う／違う」で答える。その反応がこの道具の結果として返ってくる。",
    strict: true,
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        label: { type: "string", description: "この思い出のあなたの名前（12字以内）。付け方は「名前の付け方」に従う" },
        sentence: {
          type: "string",
          description: "今回の行動に見えた一案を自然な言葉で確かめる。場所・関係・気持ちを作らず、「〜なのかも」と言い直せる形にする。根拠の原文はevidenceへ。本文を引用だけの文にしなくてよい。",
        },
        inner: {
          type: "string",
          description:
            "本人のもう一つの言葉とのつながり。異なる二つ目の原文がなければこの道具は使わず、仮説なしで結ぶ。日常の不足・心の奥・背景を補わず、根拠の原文はevidenceへ。",
        },
        evidence: { type: "object", description: "画面には出さない照合用の根拠。sentenceとinnerそれぞれを支える、本人のひと続きの原文をそのまま。否定・条件・伝聞を削らない。", properties: { sentence: { type: "string" }, inner: { type: "string" } }, required: ["sentence", "inner"], additionalProperties: false },
      },
      required: ["label", "sentence", "inner", "evidence"],
      additionalProperties: false,
    },
  },
  {
    name: "finish_cooking",
    description:
      "振り返りの完了。本人が仮説を確かめた後、または本人の明示的な終了希望・十分に聞いても原文が不足するfinish段階で1回だけ呼ぶ。一問への『特にない』『分からない』を終了希望にしない。insight段階で仮説を省くのは、既にある原文を読み返しても推測なしにつながりを言えない場合だけ。insight_skip_reasonが必要。仮説の合意がなければinsightの項目は空にする。",
    strict: true,
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        insight_skip_reason: { anyOf: [{ type: "null" }, { type: "object", properties: {
          explanation: { type: "string", description: "非表示。既にある二つの原文から、その人についてのつながりを言うために何が不足するかを具体的に説明。直前の一問への『特にない』、問い候補切れ、回数だけを理由に省かない。" },
          evidence: { type: "array", items: { type: "string" }, description: "検討した本人の異なる原文をちょうど二つ、ひと続きの文のまま。選択の印・相づち・答えられない返事・読み取りを根拠に数えない。" },
        }, required: ["explanation", "evidence"], additionalProperties: false }], description: "通常はnull。本人に仮説を見せる前に、根拠不足で省く場合だけ記録する。" },
        title: { type: "string", description: "動画のタイトル。基本は思い出の名前" },
        editing: {
          type: "object", description: "素材帳があるときの編集。登録は冒頭へ。文を新しく書かず、字幕は確かな素材IDを選ぶ。素材帳がなければshotsを空にする。",
          properties: {
            shots: { type: "array", description: "12個まで", items: { type: "object", properties: {
              mediaId: { type: "string" }, from: { type: "number", description: "動画の開始秒。bestの範囲" }, to: { type: "number", description: "動画の終了秒" },
              duration: { type: "number", description: "写真の秒数。1.2〜6秒で緩急をつける" },
              motion: { type: "string", enum: ["in", "out", "left", "right", "detail", "hold"] },
              captionIds: { type: "array", items: { type: "string" }, description: "素材帳の確かな字幕候補IDを2つまで。同じ素材に結びついた本人の原文だけを映像に重ねる。無理に選ばず空でよい" },
            }, required: ["mediaId", "from", "to", "duration", "motion", "captionIds"], additionalProperties: false } },
            sound: { type: "object", properties: { leadMediaId: { type: "string", description: "旧版の互換欄。空文字。原音は同時に映る動画の同じ区間で1度だけ鳴らす" }, leadSeconds: { type: "number", description: "旧版の互換欄。0" }, bridgeSeconds: { type: "number", description: "旧版の互換欄。0" } }, required: ["leadMediaId", "leadSeconds", "bridgeSeconds"], additionalProperties: false },
          }, required: ["shots", "sound"], additionalProperties: false,
        },
        scenes: {
          type: "array",
          description: "使う場面。基本は番号順（時系列）で最大12個。本人の言葉がある場面と山場を優先する。選ばれた素材の抜けはサーバーが補う",
          items: {
            type: "object",
            properties: {
              media: { type: "integer", description: "写真メモの写真・動画の番号" },
              caption: {
                type: "string",
                description:
                  "写真に乗せる一言。この写真を見せたとき（本人が選んだとき）に本人が言った一文を、まるごとそのまま（言い換えない・一部だけ切り取らない・つなげない・28字以内。動画では「」つきで出る）。合う一文がなければ、写真メモ（何が写っているか）の言葉の一部をそのまま15字以内で（言い換えない・足さない）。どちらでもない一言は動画に出ない",
              },
              beat: {
                type: "string",
                enum: ["before", "moment", "turn"],
                description:
                  "この場面の役（動画の語りの背骨）。before＝最初の場面で、その前に思っていたこと・きっかけを本人が話したとき（動画で「その前は、」が付く）。turn＝本人が話した、想像とちがったこと・予定どおりにいかなかったことの場面（「でも、」が付く。1つだけ）。そのほかは moment。本人が話していなければ before・turn にしない（本人の言葉そのままの一言がない場面は、自動で moment になる）",
              },
            },
            required: ["media", "caption", "beat"],
            additionalProperties: false,
          },
        },
        peak_media: {
          type: "integer",
          description: "会話でいちばん気持ちが動いた場面の写真・動画の番号（写真メモの番号）。scenes にも入れる。動画では写真の最後に長く出て、本人の言葉につながる",
        },
        quote: { type: "string", description: "山場で本人が言った一文をそのまま（言い換えない）。なければ、会話で心に残った本人の一文。引用できなければ空文字" },
        keep_quote: {
          type: "string",
          description: "動画の最後に出る、本人がこの思い出を残したい理由を言った一文をそのまま（言い換えない・つなげない。60字以内）。quote とは別の一文。本人が自分の言葉で理由を話していなければ空文字",
        },
        trip_color: {
          type: "string",
          enum: [...TRIP_COLOR_KEYS, ""],
          description: `この思い出の色。本人が会話で色を言ったときだけ（${TRIP_COLOR_KEYS.map((k) => `${k}＝${TRIP_COLORS[k][0]}`).join("、")}）。言っていなければ空文字`,
        },
        motifs: {
          type: "array",
          description: `本人が話したもののうち、動画に小さな絵で出すもの（最大3つ）。本人がその写真について話したものだけ。${MOTIFS.map((m) => `${m}＝${MOTIF_NAMES[m]}`).join("、")}`,
          items: {
            type: "object",
            properties: {
              media: { type: "integer", description: "そのものを話した写真・動画の番号（scenes に入れたもの）" },
              motif: { type: "string", enum: [...MOTIFS] },
            },
            required: ["media", "motif"],
            additionalProperties: false,
          },
        },
        touches: {
          type: "array",
          description:
            "素材と演出（1〜3つ。合うものがなければ空の配列）。会話からくみ取った、そのときらしい素材（感覚・気持ち・口ぐせやノリ・時間の感じ・動き・思っていたこととのちがい など）を、その写真の場面で、下の部品を組み合わせて見せる。決まった組み合わせはない。本人が見ていたもの・感じていたことを、動画もいっしょに見るように選ぶ。前の思い出の動画と同じ使い方は避ける。使わない部品は空文字",
          items: {
            type: "object",
            properties: {
              media: { type: "integer", description: "その素材を本人が話した写真・動画の番号（scenes に入れたもの）" },
              material: { type: "string", description: "素材の種類を短く（例：感覚・気持ち・口ぐせ・時間・動き・ちがい）" },
              words: { type: "string", description: "素材のもとになった本人の言葉を、その写真について本人が言った返事から、そのまま短く（言い換えない・20字くらいまで）" },
              color: { type: "string", enum: ["", ...TRIP_COLOR_KEYS], description: `その写真の、この色だけを残し、ほかの色を静かに引く。本人がその写真で色を言ったときだけ（${TRIP_COLOR_KEYS.map((k) => `${k}＝${TRIP_COLORS[k][0]}`).join("、")}）。写真の色から想像しない` },
              pace: { type: "string", enum: ["", "slow", "quick"], description: "場面の時間の流れ。slow＝ゆっくり長く（ぼーっと見ていた・時間が止まった）、quick＝はっと寄って短く（一気に・あっという間）" },
              light: { type: "string", enum: ["", "warm", "cool", "sparkle"], description: "写真にのせる光。warm＝あたたかい光が流れる、cool＝すずしい光、sparkle＝小さなきらめき" },
              word: { type: "string", description: "動画で目立たせる本人の言葉（words の中の言葉をそのまま・12字まで）。場面の一言にあればそこで、なければ写真の上に「」つきで出る" },
              word_style: { type: "string", enum: ["", "big", "beat", "soft", "echo"], description: "word の見せ方。big＝大きく、beat＝どきっと2回はねる、soft＝ゆっくり1文字ずつ、echo＝何度もくり返し重なる（口ぐせ）" },
              remori_line: { type: "string", description: "その場面の本人の短い原文を「」で引用するだけ（20字まで）。外側に言葉を足さない。相づちは表情と動きで伝える。山場と重い話では使わない。1本に1つまで" },
              remori_mood: { type: "string", enum: ["", "happy", "nod", "think", "remember", "cherish"], description: "その場面のREMORIの顔" },
            },
            required: ["media", "material", "words", "color", "pace", "light", "word", "word_style", "remori_line", "remori_mood"],
            additionalProperties: false,
          },
        },
        insight_label: { type: "string", description: "本人が合意した（または言い直した）ラベル" },
        insight_sentence: { type: "string", description: "その理由の一文" },
        closing: {
          type: "string",
          description: "締めの言葉（2〜3文、質問なし）。本人に見えるREMORIの最後の発言。この思い出でいちばん心に残った本人の言葉や場面にふれて、「このページに結んでおくね」の気持ちを伝える。決まり文句にしない",
        },
      },
      required: ["title", "scenes", "peak_media", "quote", "keep_quote", "trip_color", "motifs", "touches", "insight_label", "insight_sentence", "closing", "editing", "insight_skip_reason"],
      additionalProperties: false,
    },
  },
] satisfies Anthropic.Beta.BetaTool[];
