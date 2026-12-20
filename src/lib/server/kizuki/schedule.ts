// いつ、どの出来事について、たとえ話をするか（決まった計算）。設計は docs/inner-design/kizuki.md。
// - 結んだ出来事（いまは旅）1つにつき1回まで。結んでから7日以上たってから（その旅の振り返りと重ならないように）
// - 新しいたとえ話は24時間に1回まで（REMORIが節目で声をかける。一度に何回もしない）
// - 「また今度」を選んだ出来事は、7日たったら、もう一度さそう
// - 途中のたとえ話があれば、まずその続き
// DBにもAIにもふれないので server-only を付けない（テストから直接読む）。

import type { Phase } from "./steps";

export const WAIT_DAYS = 7;
export const GAP_HOURS = 24;
const DAY = 86_400_000;

export type TalkRow = { id: string; about_memory_id: string | null; phase: Phase; created_at: string; ended_at: string | null };

export type Next =
  | { state: "active"; talkId: string } // 途中のたとえ話の続き
  | { state: "ready"; aboutId: string; reuseTalkId: string | null } // 新しく話せる（「また今度」のあとなら、その行を使い直す）
  | { state: "waiting"; availableAt: string } // まだ早い
  | { state: "none" }; // 話せる出来事がない（まだ結んでいない・全部話した）

export const isOpen = (phase: Phase) => phase !== "done" && phase !== "declined";

export function nextTalk(events: { id: string; boundAt: string }[], talks: TalkRow[], now: number = Date.now()): Next {
  const active = talks.filter((t) => isOpen(t.phase)).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (active) return { state: "active", talkId: active.id };

  const lastStart = Math.max(0, ...talks.map((t) => Date.parse(t.created_at)));
  const gapUntil = lastStart ? lastStart + GAP_HOURS * 3_600_000 : 0;
  const byEvent = new Map(talks.filter((t) => t.about_memory_id).map((t) => [t.about_memory_id as string, t]));

  // 出来事ごとに、話せるようになる時刻（もう話した出来事は外す）
  const openings: { id: string; at: number; boundAt: string; reuse: string | null }[] = [];
  for (const event of events) {
    const talk = byEvent.get(event.id);
    if (talk && talk.phase !== "declined") continue;
    const from = talk ? Date.parse(talk.ended_at ?? talk.created_at) : Date.parse(event.boundAt);
    openings.push({ id: event.id, at: from + WAIT_DAYS * DAY, boundAt: event.boundAt, reuse: talk?.id ?? null });
  }
  if (!openings.length) return { state: "none" };

  // いま話せる出来事のうち、いちばん新しく結んだもの
  const ready = openings.filter((o) => o.at <= now).sort((a, b) => b.boundAt.localeCompare(a.boundAt))[0];
  if (ready && now >= gapUntil) return { state: "ready", aboutId: ready.id, reuseTalkId: ready.reuse };
  const soonest = Math.min(...openings.map((o) => o.at));
  return { state: "waiting", availableAt: new Date(Math.max(soonest, gapUntil)).toISOString() };
}
