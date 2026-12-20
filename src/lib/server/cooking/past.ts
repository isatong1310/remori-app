import type { MemoryRow } from "../memories";
import type { Companions } from "@/lib/trip";

// 過去の旅のメタデータから隣の旅を選ぶ。AIへ渡す記憶はlayer-context.tsで組み立てる。
export const DONE_STATUSES = ["simmering", "served"];

export type PastTrip = {
  id: string;
  title: string | null;
  start_date: string | null;
  end_date: string | null;
  place_name: string | null;
  companions: Companions | null;
  companions_note: string | null;
};

// この旅の前に終わった最も近い旅。なければ、この旅のあとに行った最も近い旅。
export function pickNeighbor(trips: PastTrip[], memory: MemoryRow): { trip: PastTrip; before: boolean } | null {
  const start = memory.start_date ?? "9999-12-31";
  const before = trips.filter((t) => (t.end_date ?? "") <= start).sort((a, b) => (b.end_date ?? "").localeCompare(a.end_date ?? ""));
  if (before[0]) return { trip: before[0], before: true };
  const after = trips.filter((t) => (t.end_date ?? "") > start).sort((a, b) => (a.start_date ?? "").localeCompare(b.start_date ?? ""));
  return after[0] ? { trip: after[0], before: false } : null;
}
