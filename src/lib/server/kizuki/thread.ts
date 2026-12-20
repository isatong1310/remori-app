// 旅の前のきみ（0回目）ときみの糸（旅をまたいだ変わり方）。DBにもAIにもふれないので server-only を付けない（テストから直接読む）。
// 10/23 社長：「旅に行っていない1回目の時に話すとどうなるのか…1回目の旅しか素材がない時にどういうふうに扱うのか」
// 「旅と旅を通して、こいつはこういう風に変化したみたいな、それこそライフチャートみたいなの…もっと適してる表し方があるならそっち」
// → ライフチャートは浮き沈み（良い・悪い）を表すので、決めつけないREMORIに合わない。旅を結び目にした1本の糸に、旅ごとに変わったことを言葉で並べる。
// → 旅の前に、旅の記録の整理と同じ4つの物差しで本人に選んでもらう（AIを呼ばない）。1つ目の旅から「旅の前のきみ」とくらべられる。

import { z } from "zod";
import { AXES, UNKNOWN } from "../cooking/signals";
import type { KizukiEvent } from "./shapes";

export const BASELINE_KEYS = ["valued", "role", "unplanned", "after"] as const;
export type BaselineKey = (typeof BASELINE_KEYS)[number];
// 選べる答え（記録の整理の言葉と同じ。分からない・なかった は旅の前には聞かない）
export const BASELINE_OPTIONS: Record<BaselineKey, string[]> = Object.fromEntries(
  BASELINE_KEYS.map((key) => [key, (AXES[key].options as readonly string[]).filter((o) => o !== UNKNOWN && o !== "なかった")]),
) as Record<BaselineKey, string[]>;
const answer = (key: BaselineKey) => z.string().refine((v) => BASELINE_OPTIONS[key].includes(v));
export const BaselineAnswers = z.object({ valued: answer("valued"), role: answer("role"), unplanned: answer("unplanned"), after: answer("after") });
export type Baseline = z.infer<typeof BaselineAnswers>;

const WORDS: Record<BaselineKey, string> = { valued: "思い出で大事にしたいもの", role: "思い出での役まわり", unplanned: "予定どおりにいかないとき", after: "終わったあとの気持ち" };
const known = (v: unknown): v is string => typeof v === "string" && v !== "" && v !== UNKNOWN;

// 「いまのきみ」の材料：旅の前の答えと、旅の記録の整理（本人に未確認）がちがった所
export function baselineLines(baseline: Baseline | null, events: KizukiEvent[]): string[] {
  if (!baseline) return [];
  const lines = [
    "# はじめる前のきみ（思い出を結ぶ前に、本人が自分で選んだ答え）",
    `- ${BASELINE_KEYS.map((k) => `${WORDS[k]}：${baseline[k]}`).join("／")}`,
  ];
  for (const event of events.filter((e) => !e.heavy)) {
    for (const key of BASELINE_KEYS) {
      const seen = event.axes?.[key];
      if (known(seen) && seen !== baseline[key]) lines.push(`- はじめる前の答えとちがったこと：「${event.title}」では、${WORDS[key]}が「${baseline[key]}」（はじめる前）→「${seen}」（記録の整理・本人に未確認）`);
    }
  }
  return lines;
}

export type ThreadInsight = { aboutId: string; change: string; reaction: "yes" | "partly" | "no" | null };
export type ThreadTrip = { id: string; title: string; date: string | null; heavy: boolean; label: string | null; valued: string | null; change: string | null };
export type Thread = { before: (Baseline & { at: string }) | null; trips: ThreadTrip[] };

// きみの糸：旅の前 → 旅（古い順）。旅ごとに、本人が「合ってる」と答えた名前・大事にしていたもの・前とくらべての1文。
// 重い話の旅は名前と日付だけ。「違う」と答えた「いまのきみ」の1文は出さない。本の中の言葉（本人の引用・動画）は入れない
export function buildThread(events: KizukiEvent[], insights: ThreadInsight[], before: { answers: Baseline; at: string } | null): Thread {
  const trips = [...events]
    .sort((a, b) => (a.date ?? a.boundAt).localeCompare(b.date ?? b.boundAt))
    .map((e) => {
      // 最新の答えが「違う」なら、古い候補を探し直して復活させない。
      const found = [...insights].reverse().find((i) => i.aboutId === e.id);
      return {
        id: e.id,
        title: e.title,
        date: e.date,
        heavy: e.heavy,
        label: e.heavy ? null : e.confirmedLabel ?? null,
        valued: !e.heavy && known(e.axes?.valued) ? e.axes!.valued! : null,
        change: e.heavy || found?.reaction === "no" || found?.reaction === "partly" ? null : found?.change.trim() || null,
      };
    });
  return { before: before ? { ...before.answers, at: before.at } : null, trips };
}
