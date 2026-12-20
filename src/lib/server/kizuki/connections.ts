import type { Evidence } from "./evidence";
import { containsBookWords, HEAVY, type KizukiEvent } from "./shapes";
import { correctionForView, type Feedback } from "./feedback";

type Finding = { id: string; meaning: string; evidence?: Evidence[]; feedback?: Feedback; reaction: "yes" | "partly" | "no" | null };
export type ThreadConnection = { id: string; from: string; to: string; text: string; confirmed: boolean; corrected?: boolean };

// 似た日付や座標を理由につながりを作らない。根拠にした旅が2つ以上ある仮説だけ。
export function buildConnections(events: KizukiEvent[], findings: Finding[]): ThreadConnection[] {
  const links: ThreadConnection[] = [];
  const safeIds = new Set(events.filter(e => !e.heavy).map(e => e.id));
  for (const finding of findings) {
    // 場面や変化そのものを否定したときは、元の旅の組を勝手につなぎ直さない。
    const correction = finding.feedback?.reason === "meaning" || finding.feedback?.reason === "wording" ? correctionForView(finding.feedback, events) : "";
    const text = correction || finding.meaning;
    if ((!correction && (finding.reaction === "no" || finding.reaction === "partly")) || HEAVY.test(text) || containsBookWords(text, events)) continue;
    const ids = [...new Set((finding.evidence ?? []).map(e => e.eventId).filter(id => safeIds.has(id)))];
    if (ids.length < 2) continue;
    ids.slice(1).forEach(id => links.push({ id: `${finding.id}:${ids[0]}:${id}`, from: ids[0], to: id, text, confirmed: !!correction || finding.reaction === "yes", ...(correction ? { corrected: true } : {}) }));
  }
  return links;
}
