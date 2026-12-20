import "server-only";
import { supabase } from "../clients";
import type { MemoryRow } from "../memories";
import type { TripCard } from "./memory-note";
import { getSelfName } from "../owners";
import { DONE_STATUSES, pickNeighbor, type PastTrip } from "./past";
import { cardText, noteText, shortText } from "./memory-layers";
import { loadHypothesisNote } from "./hypothesis-note";
import { relatedBookText } from "../book-summary";

// 本人が直近に名前を出した昔の旅だけを、所有する旅から1件選ぶ。
export function mentionedTrip(trips: PastTrip[], words: string[], exceptId?: string): PastTrip | null {
  const recent = words.slice(-3).map(w => w.slice(0, 1000));
  return [...trips].sort((a, b) => (b.end_date ?? "").localeCompare(a.end_date ?? ""))
    .find(t => t.id !== exceptId && t.title && t.title.length >= 2 && recent.some(w => w.includes(t.title!))) ?? null;
}

export async function layeredPastText(memory: MemoryRow, words: string[] = []): Promise<string> {
  const [tripsResult, noteResult, selfName] = await Promise.all([
    supabase.from("memories").select("id, title, start_date, end_date, place_name, companions, companions_note")
      .eq("owner_id", memory.owner_id).neq("id", memory.id).in("status", DONE_STATUSES),
    loadHypothesisNote(memory.owner_id),
    getSelfName(memory.owner_id),
  ]);
  if (tripsResult.error) throw tripsResult.error;
  const trips = tripsResult.data as PastTrip[];
  const neighbor = pickNeighbor(trips, memory);
  const mentioned = mentionedTrip(trips, words, neighbor?.trip.id);
  const lines = ["# 持ち主とぼくの関係", `- いっしょに振り返る思い出は、これで${trips.length + 1}回目。`];
  if (selfName) lines.push(`- 持ち主の名前：「${shortText(selfName, 40)}」。ときどき呼んでよい。`);
  const note = noteText(noteResult);
  if (note) lines.push("# 記憶ノート（未確認・本人の回答・否定を区別する）", note);
  for (const [trip, heading] of [
    [neighbor?.trip, neighbor?.before ? "一つ前の思い出" : "この思い出のあとの思い出（昔の思い出を振り返っている）"],
    [mentioned, "本人が名前を出した昔の思い出（この話題のときだけ使う）"],
  ] as const) {
    if (!trip) continue;
    const result = await supabase.from("trip_cards").select("card").eq("memory_id", trip.id).maybeSingle();
    if (result.error) throw result.error;
    if (result.data?.card) lines.push(`# ${heading}「${shortText(trip.title, 60)}」（${shortText(trip.start_date, 10)}）`, cardText(result.data.card as TripCard));
    // カードがなければ、元のログや動画構成へフォールバックしない。
  }
  const related = mentioned?.id ?? neighbor?.trip.id;
  if (related) lines.push(await relatedBookText(memory.owner_id, related, !mentioned));
  return lines.filter(Boolean).join("\n");
}
