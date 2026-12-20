import "server-only";
import { supabase } from "../clients";
import { acquireLock, releaseLock } from "../locks";
import { kizukiRecordId } from "./record-id";
import type { Baseline } from "./thread";

// 旅の前のきみ（thread.ts）。表は kizuki_talks を使う（seed.kind = "baseline"・about_memory_id は空。DBの形は変えない）。持ち主に1つだけ

type BaselineRow = { id: string; created_at: string; seed: { kind?: string } | null; outcome: { answers?: Baseline } | null };

export async function loadBaseline(ownerId: string): Promise<{ answers: Baseline; at: string } | null> {
  const { data, error } = await supabase.from("kizuki_talks").select("id, created_at, seed, outcome").eq("owner_id", ownerId).order("created_at", { ascending: true });
  if (error) throw error;
  const row = (data as unknown as BaselineRow[]).find((r) => r.seed?.kind === "baseline" && r.outcome?.answers);
  return row ? { answers: row.outcome!.answers!, at: row.created_at } : null;
}

// もう答えていたら false（答えは上書きしない。旅の前の答えなので）
export async function saveBaseline(ownerId: string, answers: Baseline): Promise<boolean> {
  const lockName = `baseline-${ownerId}`;
  const token = await acquireLock(lockName, 310_000);
  if (!token) return false;
  try {
    if (await loadBaseline(ownerId)) return false;
    // 古い画面や直接の送信から、結んだ後の答えを「旅の前」として作らせない。
    const { count, error: memoryError } = await supabase.from("memories")
      .select("id", { count: "exact", head: true }).eq("owner_id", ownerId).in("status", ["simmering", "served"]);
    if (memoryError) throw memoryError;
    if ((count ?? 0) > 0) return false;
    const now = new Date().toISOString();
    const { error } = await supabase.from("kizuki_talks").insert({
      id: kizukiRecordId("baseline", ownerId),
      owner_id: ownerId,
      about_memory_id: null,
      seed: { kind: "baseline" },
      phase: "done",
      state: {},
      messages: [],
      outcome: { answers },
      created_at: now,
      updated_at: now,
      ended_at: now,
    });
    if (error?.code === "23505") return false;
    if (error) throw error;
    return true;
  } finally {
    await releaseLock(lockName, token);
  }
}
