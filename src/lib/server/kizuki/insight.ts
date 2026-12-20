import "server-only";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { anthropic, MODELS, supabase } from "../clients";
import { logUsage } from "../usage";
import { aiLimitReached } from "../limits";
import { acquireLock, releaseLock } from "../locks";
import { logError } from "../log";
import { getSelfName } from "../owners";
import { chooseShape, materialLines } from "./shapes";
import { checkInsight, INSIGHT_RULES, InsightDraft, insightMaterial, type Insight, type PastInsight } from "./insight-rules";
import { loadCarried, loadEvents, loadOverview, loadReactions } from "./talk";
import { loadBaseline } from "./baseline";
import { baselineLines } from "./thread";
import { kizukiRecordId } from "./record-id";
import { relatedBookText } from "../book-summary";
import { HEAVY } from "./shapes";
import { hypothesisFingerprint } from "../cooking/memory-layers";
import { evidenceMaterial } from "./evidence";
import { feedbackMaterial, type Feedback } from "./feedback";
import type { Leaning } from "./shapes";
import { commonQuestion, isCommonQuestion, choseBothOrNeither } from "./steps";
import { insightAnchorMaterial } from "./insight-anchor";

// 「いまのきみ」を、結んだ旅1つにつき1回だけ作る（insight-rules.ts）。表は kizuki_talks を使う（seed.kind = "insight"・about_memory_id は空にして、会話のたとえ話とぶつけない）。
// 作るのは旅を結んだあと（会話の after）と、ホームを開いたときにまだないとき（裏で）。同時に作らないよう、持ち主ごとの鍵をかける。

export type InsightRow = {
  id: string;
  created_at: string;
  seed: { kind: "insight"; aboutId: string; shape: string; material: string[] };
  outcome: { insight: Omit<Insight, "sides" | "question" | "pairOrder" | "change"> & { change?: string }; offer: Pick<Insight, "sides" | "question" | "pairOrder">; choice: "keep" | "skip" | null; question: string | null; feedback?: Feedback; initialLeaning?: Leaning };
};

// 確保した行もふくむ（outcome が空＝作っている途中、outcome.failed＝作れなかった）
export async function loadInsightRows(ownerId: string): Promise<(Omit<InsightRow, "outcome"> & { outcome: InsightRow["outcome"] | { failed: true } | null })[]> {
  const { data, error } = await supabase
    .from("kizuki_talks")
    .select("id, created_at, seed, outcome")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as unknown as InsightRow[]).filter((r) => r.seed?.kind === "insight");
}
export async function loadInsights(ownerId: string): Promise<InsightRow[]> {
  return (await loadInsightRows(ownerId)).filter((r): r is InsightRow => !!r.outcome && "insight" in r.outcome && !!r.outcome.insight);
}

// 結んだ旅のうち、いちばん新しいものに「いまのきみ」がまだなければ作る。作った（またはもうあった）ら true
// limits.ts の insightPerTrip（2）と同じ。1回の確保の中の作り直しまで
const INSIGHT_ATTEMPTS = 2;
export async function makeInsight(ownerId: string, retry = false): Promise<boolean> {
  const lockName = `insight-${ownerId}`;
  let token: string | null = null;
  let claimed: string | null = null;
  try {
    token = await acquireLock(lockName, 310_000);
    if (!token) return false;
    const [events, insights, carried] = await Promise.all([loadEvents(ownerId), loadInsights(ownerId), loadCarried(ownerId)]);
    const light = events.filter((e) => !e.heavy).sort((a, b) => b.boundAt.localeCompare(a.boundAt));
    const latest = light[0];
    if (!latest) return false;
    if (insights.some((r) => r.seed.aboutId === latest.id && (!retry || !!r.outcome.offer?.question?.trim()))) return true;
    if (await aiLimitReached(ownerId, latest.id, "insight")) return false;

    // ホームが記録カードの作成より先に開かれても、材料なしで1回を使い切らない。
    if (latest.cardReady === false) return false;

    const reactions = await loadReactions(ownerId);
    const recent = [...insights].reverse().filter(r => reactions.get(`insight:${r.id}`) === "yes").slice(0, 3);
    const shape = chooseShape(events, recent.map((r) => r.seed.shape));
    const [overview, selfName, baseline] = await Promise.all([loadOverview(ownerId, carried, events), getSelfName(ownerId), loadBaseline(ownerId).catch(() => null)]);
    const base = { shape: shape.key, aboutId: latest.id, previous: null, avoid: recent.map((r) => r.outcome.insight.metaphor) };
    const material = materialLines(base, events, overview);
    const book = await relatedBookText(ownerId, latest.id);
    if (book && !HEAVY.test(book)) material.push(book);
    if (selfName) material.splice(1, 0, `- 持ち主が教えてくれた名前：「${selfName}」（使わなくてよい）`);
    material.push(...baselineLines(baseline?.answers ?? null, [latest]));
    const past: PastInsight[] = insights.map((r) => ({ metaphor: r.outcome.insight.metaphor, meaning: r.outcome.insight.meaning, format: r.outcome.insight.format, feedback: r.outcome.feedback, trips: r.outcome.insight.trips, reaction: reactions.get(`insight:${r.id}`) ?? null }));
    const allowMetaphor = light.length % 3 === 0 && !past.slice(-2).some(p => p.format === "metaphor" || (!p.format && p.metaphor));
    material.push(`# 使える具体的な場面\n${JSON.stringify(evidenceMaterial(light.slice(0, 6)))}`);
    material.push(`# 出し方\nたとえ：${allowMetaphor ? "使ってもよい" : "今回は使わない"}`);
    material.push("# 本人の訂正（最優先）", ...past.slice(-6).map(p => feedbackMaterial(p.feedback)).filter(Boolean));
    const sharedQuestion = ["both", "neither"].includes(insights.at(-1)?.outcome.initialLeaning ?? "") || choseBothOrNeither(past.slice(-2).map(p => p.feedback?.words ?? ""));
    if (sharedQuestion) material.unshift("# 今回の問いは二択にしない。二つのsidesに共通していることを聞く。");
    material.unshift(...insightAnchorMaterial(light));
    const prompt = `${INSIGHT_RULES}\n\n${insightMaterial(material, past)}`;

    // 同じ持ち主・旅から同じUUID（v8）を作り、AIを呼ぶ前に1回分を確保する。
    // 鍵の期限切れ・通信切断・保存失敗・不正出力のあとも、主キーの一意性で再課金を防ぐ。
    // 結果のない行は loadInsights が除く。既存の完成済みの行は上の判定でそのまま使う。
    const id = kizukiRecordId("insight", ownerId, latest.id);
    const now = new Date().toISOString();
    const claim = {
      id, owner_id: ownerId, about_memory_id: null,
      seed: { kind: "insight", aboutId: latest.id, shape: shape.key, material },
      phase: "done", state: {}, messages: [], outcome: null,
      created_at: now, updated_at: now, ended_at: now,
    };
    if (retry) {
      // 明示的な再確認だけ、失敗・期限切れ・問いのない行を再確保する。回数・費用の上限は増やさない。
      const { data: previous, error } = await supabase.from("kizuki_talks").select("outcome, updated_at").eq("id", id).eq("owner_id", ownerId).maybeSingle();
      if (error) throw error;
      if (previous) {
        const outcome = previous.outcome as InsightRow["outcome"] | { failed: true } | null;
        if (outcome && !("failed" in outcome) && (!outcome.insight || outcome.offer?.question?.trim())) return false;
        if (!outcome && Date.now() - Date.parse(previous.updated_at) < 310_000) return false;
        const replacement = { seed: claim.seed, outcome: null, updated_at: now };
        const { data, error: reclaimError } = await supabase.from("kizuki_talks").update(replacement).eq("id", id).eq("owner_id", ownerId).eq("updated_at", previous.updated_at).select("id");
        if (reclaimError) throw reclaimError;
        if (!data?.length) return false;
      } else {
        const { error: claimError } = await supabase.from("kizuki_talks").insert(claim);
        if (claimError?.code === "23505") return false;
        if (claimError) throw claimError;
      }
    } else {
      const { error: claimError } = await supabase.from("kizuki_talks").insert(claim);
      if (claimError?.code === "23505") return false;
      if (claimError) throw claimError;
    }
    claimed = id;
    // 決まりが厳しいので、1回の確保の中で作り直しを1回まで（AIは旅1つに最大2回・limits.ts の insightPerTrip）。
    // 2回とも使えなければ「作れなかった」と残し、画面で正直に知らせる（いつまでも「まとめているよ」にしない）
    let note = "";
    for (let attempt = 0; attempt < INSIGHT_ATTEMPTS; attempt++) {
      // 作り直しの前に、回数と1日の費用の上限をもう一度確かめる（前の仕組みの利用記録があっても、旅1つに2回をこえない）
      if (attempt > 0 && (await aiLimitReached(ownerId, latest.id, "insight"))) break;
      const response = await anthropic.messages.parse({
        model: MODELS.chat,
        max_tokens: 3000,
        messages: [{ role: "user", content: `${prompt}${note}` }],
        output_config: { format: zodOutputFormat(InsightDraft) },
      }, { maxRetries: 0, timeout: 90_000 });
      await logUsage("insight", response, { memoryId: latest.id, ownerId });
      if (response.stop_reason === "refusal" || !response.parsed_output) break;
      const checked = checkInsight(response.parsed_output, events, { baseline: !!baseline, requireEvidence: true, allowMetaphor });
      if (!checked.ok) {
        note = `\n\n# 前の案は使えなかった\n${JSON.stringify(response.parsed_output)}\n理由：${checked.reason}。場面の意味を保ち、違反した箇所を直す。ほかの項目もすべて検査される。`;
        continue;
      }
      if (sharedQuestion && !isCommonQuestion(checked.insight.question)) {
        note = "\n前の答えは両方・どちらでもない。二つのsidesに共通していることを聞く問いに直す。";
        continue;
      }
      if (past.some(p => (p.reaction === "no" || p.reaction === "partly") && ((!!p.metaphor && hypothesisFingerprint(p.metaphor) === hypothesisFingerprint(checked.insight.metaphor)) || (!!p.meaning && hypothesisFingerprint(p.meaning) === hypothesisFingerprint(checked.insight.meaning))))) {
        note = "\n本人が違うと言った同じたとえは使わない。別の根拠から考える。";
        continue;
      }
      const { sides, question, pairOrder, ...insight } = checked.insight;
      const { data: saved, error } = await supabase.from("kizuki_talks")
        .update({ outcome: { insight, offer: { sides, question, pairOrder }, choice: null, question: null }, updated_at: new Date().toISOString() })
        .eq("id", id).eq("owner_id", ownerId).select("id");
      if (error) throw error;
      return saved.length > 0;
    }
    await supabase.from("kizuki_talks").update({ outcome: { failed: true }, updated_at: new Date().toISOString() }).eq("id", id).eq("owner_id", ownerId);
    return false;
  } catch (error) {
    logError("makeInsight failed", error);
    // 確保したあとに通信や保存で止まったら「作れなかった」を残す（いつまでも「まとめているよ」にしない）
    if (claimed) await supabase.from("kizuki_talks").update({ outcome: { failed: true }, updated_at: new Date().toISOString() }).eq("id", claimed).eq("owner_id", ownerId).is("outcome", null).then(() => undefined, () => undefined);
    return false;
  } finally {
    if (token) await releaseLock(lockName, token);
  }
}

// 「いまのきみ」の問いを、次の旅に持っていく（keep）か、今回はいい（skip）か。答えていない「いまのきみ」にだけ
export async function carryInsight(ownerId: string, insightId: string, choice: "keep" | "skip", initialLeaning: Leaning = "unclear"): Promise<boolean> {
  const { data, error } = await supabase.from("kizuki_talks").select("id, seed, outcome, updated_at").eq("id", insightId).eq("owner_id", ownerId).maybeSingle();
  if (error) throw error;
  const row = data as unknown as (InsightRow & { updated_at: string }) | null;
  if (!row || row.seed?.kind !== "insight" || !row.outcome?.insight || row.outcome.choice) return false;
  if (choice === "keep" && !row.outcome.offer.question.trim()) return false;
  const offer = ["both", "neither"].includes(initialLeaning) ? { ...row.outcome.offer, question: commonQuestion(row.outcome.offer.sides), pairOrder: null } : row.outcome.offer;
  const question = choice === "keep" ? offer.question : null;
  if (question) {
    const { error: upsertError } = await supabase.from("carried_questions").upsert(
      { owner_id: ownerId, talk_id: row.id, shape: row.seed.shape, question, sides: offer.sides, own_words: false, pair_order: offer.pairOrder },
      { onConflict: "talk_id" },
    );
    if (upsertError) throw upsertError;
  }
  const { data: saved, error: saveError } = await supabase
    .from("kizuki_talks")
    .update({ outcome: { ...row.outcome, offer, choice, question, initialLeaning }, updated_at: new Date(Math.max(Date.now(), Date.parse(row.updated_at) + 1)).toISOString() })
    .eq("id", row.id)
    .eq("owner_id", ownerId)
    .eq("updated_at", row.updated_at)
    .select("id");
  if (saveError) throw saveError;
  return saved.length > 0;
}
