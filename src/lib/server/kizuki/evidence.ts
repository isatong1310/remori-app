import { z } from "zod";
import { HEAVY, INSIGHT_QUOTE_SPAN, bookOverlap, type KizukiEvent } from "./shapes";

export const EvidenceDraft = z.object({
  eventId: z.string().describe("根拠の思い出のid。材料にあるものそのまま"),
  source: z.enum(["keepReason", "happening", "gap", "moment", "summary"]).describe("根拠にした場面の項目"),
  scene: z.string().describe("その場面を40字以内で言い換える。本人の発言を引用しない。材料にない人・行動・写真を足さない"),
});
export type Evidence = z.infer<typeof EvidenceDraft>;
export type EvidenceEvent = KizukiEvent & { moment?: string; sure?: boolean };
export const EVIDENCE_SOURCES = ["moment", "happening", "gap", "keepReason", "summary"] as const;

// 「分からない」という記録は、場面が分かった根拠にはしない。
const UNKNOWN_ONLY = /^(?:(?:写真|動画|音声|内容|場面|中身)(?:から|だと|では|は)?[、：:]?)?(?:不明|未確認|未読|なし|わからない|分からない|読み取れなかった|読み取れない|聞き取れなかった|聞き取れない|確認できなかった|材料がない)[。！!\s]*$/u;
export const usableEvidenceText = (value: unknown): value is string => typeof value === "string" && !!value.trim() && !UNKNOWN_ONLY.test(value.trim()) && !HEAVY.test(value);
export const evidenceMaterial = (events: EvidenceEvent[]) => events.filter(e => !e.heavy && e.sure !== false).map(e => ({
  eventId: e.id, title: e.title, date: e.date,
  scenes: Object.fromEntries(EVIDENCE_SOURCES.filter(k => usableEvidenceText(e[k])).map(k => [k, e[k]])),
})).filter(e => Object.keys(e.scenes).length > 0);

// 断定的な関係や気持ちの言葉が、本人の記録にあるかを検査する。
// 全ての意味の誤りを判定するものではない。仮説の最終確認は本人が行う。
const GROUNDED_WORDS = [
  ["兄弟", "きょうだい"], ["姉妹"], ["親子"], ["恋人", "カップル", "彼氏", "彼女"], ["夫婦"],
  ["父親", "お父さん"], ["母親", "お母さん"], ["家族"], ["友達", "友だち", "友人"],
  ["寂し", "さみし", "孤独"], ["嬉し", "うれし"], ["安心", "ほっと"], ["幸せ", "幸福"],
  ["後悔"], ["羨ま", "うらやま"], ["我慢", "がまん"], ["本当は"], ["日常に足りない"],
];
const FILLERS = ["かけがえのない時間", "素敵な思い出", "経験は宝物", "人は誰でも", "誰にでもあること"];
export function groundingProblems(text: string, sources: string[]): string[] {
  const material = sources.filter(usableEvidenceText).join("\n");
  const problems: string[] = [];
  for (const group of GROUNDED_WORDS) {
    const used = group.find(word => text.includes(word));
    if (used && !group.some(word => material.includes(word))) problems.push(`「${used}」の関係・気持ちは本人の材料にない`);
  }
  for (const phrase of FILLERS) if (text.includes(phrase) && !material.includes(phrase)) problems.push(`「${phrase}」という一般論で材料を埋めない`);
  return problems;
}

export function groundingSources(events: EvidenceEvent[]): string[] {
  return events.filter(e => !e.heavy && e.sure !== false).flatMap(e => [
    ...EVIDENCE_SOURCES.map(key => e[key]),
    e.confirmedInsight?.kind !== "label" ? e.confirmedInsight?.text : null,
    e.confirmedInsight?.supplement, e.correction, ...e.bookWords,
  ].filter(usableEvidenceText));
}

export function checkEvidence(evidence: Evidence[], events: EvidenceEvent[]): boolean {
  return evidenceProblems(evidence,events).length === 0;
}
export function evidenceProblems(evidence: Evidence[], events: EvidenceEvent[]): string[] {
  const light = events.filter(e => !e.heavy && e.sure !== false);
  if (!evidence.length || evidence.length > 3) return ["evidenceは1〜3場面必要"];
  const problems:string[]=[];
  for (const [index,item] of evidence.entries()) {
    const event = light.find(e => e.id === item.eventId);
    const name=`evidence[${index}]`;
    if (!event || !usableEvidenceText(event[item.source])) problems.push(`${name}の思い出か項目が材料にない。分からない欄を根拠にせず、使える場面がなければ出さない`);
    if (!item.scene.trim() || [...item.scene].length > 40) problems.push(`${name}.sceneを1〜40字にする`);
    if (HEAVY.test(item.scene) || /[「」『』“”"]|べき|診断|タイプ|保存|預ける/u.test(item.scene)) problems.push(`${name}.sceneの引用記号・重い言葉・評価語を使わない`);
    if (event) problems.push(...groundingProblems(item.scene, groundingSources([event])).map(problem => `${name}.scene: ${problem}`));
    const overlap=bookOverlap(item.scene,events,INSIGHT_QUOTE_SPAN);
    if(overlap)problems.push(`${name}.sceneの「${overlap}」が本の中の言葉と重なる。場面の意味を保ち、語順や言葉を変える`);
  }
  const available = light.filter(e => EVIDENCE_SOURCES.some(k => usableEvidenceText(e[k])));
  if(new Set(evidence.map(e => e.eventId)).size < Math.min(2, available.length))problems.push("2つの異なる思い出から根拠を選ぶ");
  return problems;
}
