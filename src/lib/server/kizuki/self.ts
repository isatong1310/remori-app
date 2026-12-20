import "server-only";
import { supabase } from "../clients";
import { findChanges } from "./changes";
import { changesWithReactions, loadCarried, loadEvents, loadReactions, recordOf, talkStatus, type Reaction } from "./talk";
import { loadInsightRows, type InsightRow } from "./insight";
import { loadBaseline } from "./baseline";
import { loadHypothesisNote } from "../cooking/hypothesis-note";
import { hypothesisWords, selectedHypotheses } from "../cooking/memory-layers";
import { buildThread } from "./thread";
import type { Feedback } from "./feedback";
import { compareAnswer } from "./comparison";
import { buildConnections } from "./connections";
import { containsBookWords, HEAVY } from "./shapes";


// 変化を本人と確かめる（変化の候補への「合ってる・ちょっと違う・違う」）と、ホーム（REMORIの底）に渡すもの。設計は docs/inner-design/kizuki.md 13。
// 本人の名前は、いちばん最初の設定で聞く（owners.self_name・/api/owner/self-name。10/22 社長「一番最初の段階で名前を聞けばいいと思う」）
// 社長 10/22「remoriでは旅行などそうじたものを分析してくれる感じにしたい。自己認識、変化を一緒に見つけてくれる感じ」

// ---------- 変化を確かめる ----------

// いまの変化の候補にだけ答えられる（鍵が古い・作りものなら false）。同じ候補に答え直したら、新しい答えに置きかえる
export async function reactToChange(ownerId: string, key: string, reaction: Reaction, words = "", reason?: Feedback["reason"]): Promise<boolean> {
  // 「いまのきみ」への答え（鍵は insight:<id>）
  if (key.startsWith("insight:")) {
    const { data, error } = await supabase.from("kizuki_talks").select("id, seed, outcome, updated_at").eq("owner_id", ownerId).eq("id", key.slice(8)).maybeSingle();
    if (error) throw error;
    const row = data as unknown as (InsightRow & {updated_at:string}) | null;
    if (!row || row.seed?.kind !== "insight" || !row.outcome?.insight) return false;
    const now = new Date(Math.max(Date.now(), Date.parse(row.updated_at) + 1)).toISOString();
    const feedback: Feedback = { reaction, words: words.trim().slice(0,300), ...(reason ? {reason} : {}), at: now };
    const { data: saved, error: saveError } = await supabase.from("kizuki_talks").update({outcome:{...row.outcome,feedback},updated_at:now})
      .eq("owner_id",ownerId).eq("id",row.id).eq("updated_at",row.updated_at).select("id");
    if (saveError) throw saveError;
    return saved.length > 0;
  }
  const carried = await loadCarried(ownerId);
  const answered = key.startsWith("answer:") ? carried.find(r => `answer:${r.id}` === key && r.answered_at && r.leaning) : null;
  const change = answered ? {text:answered.question} : findChanges(carried.map(recordOf)).find((c) => c.key === key);
  if (!change) return false;
  const { error } = await supabase
    .from("kizuki_reactions")
    .upsert({ owner_id: ownerId, key, text: change.text, reaction, created_at: new Date().toISOString() }, { onConflict: "owner_id,key" });
  if (error) throw error;
  return true;
}

// ---------- ホーム（REMORIの底）に渡すもの ----------
// いまたとえ話ができるか・持っていった問い・変化の候補（本人の答えつき）。アプリの画面は開発部（Codex）が作る
export async function kizukiHome(ownerId: string) {
  const [next, carried, reactions, insightRows, events, baseline] = await Promise.all([
    talkStatus(ownerId), loadCarried(ownerId), loadReactions(ownerId), loadInsightRows(ownerId).catch(() => []), loadEvents(ownerId).catch(() => []), loadBaseline(ownerId).catch(() => null),
  ]);
  const note = await loadHypothesisNote(ownerId);
  const hypotheses = note ? selectedHypotheses(note).filter(h => h.state === "unconfirmed" && !h.evidence.some(e => events.find(t => t.id === e.memoryId)?.heavy))
    .map(h => ({ key: `note:${h.id}`, text: hypothesisWords(h), reaction: null, ownWords: "" })) : [];
  const changeItems = [...hypotheses, ...changesWithReactions(findChanges(carried.map(recordOf)), reactions)].slice(0, 2);
  // 「いまのきみ」：いちばん新しいもの（すぐ見せる）と、これまでのもの（変化の流れ）。答えの中身（本の中の言葉）はふくまない
  const insights = insightRows.filter((r) => !!r.outcome && "insight" in r.outcome && !!r.outcome.insight) as InsightRow[];
  // いちばん新しい旅の「いまのきみ」を2回とも作れなかったら、正直に知らせる（いつまでも「まとめているよ」にしない）
  const latestTrip = events.filter((e) => !e.heavy).sort((a, b) => b.boundAt.localeCompare(a.boundAt))[0];
  const stale = (r: { created_at: string }) => Date.now() - Date.parse(r.created_at) > 10 * 60 * 1000;
  const insightFailed = !!latestTrip && insightRows.some((r) => r.seed.aboutId === latestTrip.id && (r.outcome ? "failed" in r.outcome : stale(r)));
  const view = (r: (typeof insights)[number]) => ({
    id: r.id, aboutId: r.seed.aboutId, createdAt: r.created_at, metaphor: r.outcome.insight.metaphor, meaning: r.outcome.insight.meaning, change: r.outcome.insight.change ?? "", trips: r.outcome.insight.trips,
    question: r.outcome.offer.question, carried: r.outcome.choice, reaction: reactions.get(`insight:${r.id}`) ?? null,
    format: r.outcome.insight.format ?? "metaphor", sides: r.outcome.offer.sides, initialLeaning: r.outcome.initialLeaning ?? "unclear",
    evidence: (r.outcome.insight.evidence ?? []).flatMap(e => {const trip=events.find(t=>t.id===e.eventId&&!t.heavy);return trip && !containsBookWords(e.scene,events) ? [{eventId:e.eventId,title:trip.title,scene:e.scene}] : [];}),
    ownWords: r.outcome.feedback?.words && !HEAVY.test(r.outcome.feedback.words) && !containsBookWords(r.outcome.feedback.words, events) ? r.outcome.feedback.words : "",
    reason: r.outcome.feedback?.reason,
  });
  const insightItems = insights.map(view);
  return {
    talk: next.state === "waiting" ? { state: next.state, availableAt: next.availableAt } : { state: next.state },
    // 持っていった問い（新しい順）。答えの中身は出さない
    // answeredMemoryId・answeredAt：答えた旅とそのとき（答えた旅がいちばん新しい旅かを、アプリが確かめるため・10/22 Codexの通しの確認③）
    questions: [...carried].reverse().map((r) => ({
      question: r.question,
      state: r.answered_at ? "answered" : r.asked_memory_id ? "asked" : "waiting",
      answeredMemoryId: r.answered_at ? r.asked_memory_id : null,
      answeredAt: r.answered_at,
    })),
    // 変化の候補（「〜なのかも」の形）。「違う」と答えたものは出さない。changes は前の形（文だけ）、changeItems は答えのボタン用
    changes: changeItems.map((c) => c.text),
    changeItems,
    insight: insightItems.at(-1) ?? null,
    insightFailed,
    insights: insightItems.slice(0, -1).reverse().filter((i) => i.reaction !== "no").map(({ id, createdAt, metaphor, meaning, trips, reaction }) => ({ id, createdAt, metaphor: metaphor || meaning, trips, reaction })),
    connections: buildConnections(events, insights.map(r=>({id:r.id,meaning:r.outcome.insight.meaning,evidence:r.outcome.insight.evidence,feedback:r.outcome.feedback,reaction:reactions.get(`insight:${r.id}`)??null}))),
    comparisons: carried.flatMap(r=>{
      const trip=events.find(e=>e.id===r.asked_memory_id&&!e.heavy);
      if(!trip||!r.answered_at||!r.leaning||containsBookWords(r.question,events))return [];
      const mark=Array.isArray(r.kizuki_talks)?r.kizuki_talks[0]:r.kizuki_talks;
      return [compareAnswer({id:r.id,question:r.question,sides:r.sides,before:mark?.outcome?.initialLeaning??"unclear",after:r.leaning,eventTitle:trip.title,reaction:reactions.get(`answer:${r.id}`)??null})];
    }).reverse(),
    // 旅の前のきみ（0回目）と、きみの糸（旅ごとの変わり方）
    baseline: baseline ? { ...baseline.answers, at: baseline.at } : null,
    thread: buildThread(events, insights.map((r) => ({ aboutId: r.seed.aboutId, change: r.outcome.insight.change ?? "", reaction: reactions.get(`insight:${r.id}`) ?? null })), baseline).trips,
  };
}
