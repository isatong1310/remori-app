import "server-only";
import { supabase } from "../clients";
import type { MemoryRow } from "../memories";

export type RevisitAnswer = { id: string; memory_id: string; answer: string; created_at: string; title: string | null };

// 元の思い出のフォルダに、回答を渡した会話IDだけを一度書く。
// 会話の書きかけを消しても使用済みの印は残る。回答本文・DBの形は変えない。
export async function claimRevisit(memory: MemoryRow): Promise<RevisitAnswer | null> {
  const { data: trips, error } = await supabase.from("memories").select("id,title")
    .eq("owner_id", memory.owner_id).eq("status", "served").neq("id", memory.id);
  if (error) throw error;
  if (!trips?.length) return null;
  const { data: answers, error: answerError } = await supabase.from("revisits").select("id,memory_id,answer,created_at")
    .in("memory_id", trips.map(t => t.id)).order("created_at", { ascending: false });
  if (answerError) throw answerError;
  const bucket = supabase.storage.from("media");
  for (const answer of answers ?? []) {
    // 古い長すぎる値は切らずに見送る。原文の途中を切って意味を変えない。
    if (typeof answer.answer !== "string" || !answer.answer.trim() || answer.answer.length > 500) continue;
    const path = `${answer.memory_id}/revisit-used-${answer.id}.json`;
    const result = await bucket.upload(path, new Blob([JSON.stringify({ memoryId: memory.id })], { type: "application/json" }), { upsert: false, contentType: "application/json" });
    if (result.error) {
      if (String(result.error.statusCode) !== "409" && !/already exists/i.test(result.error.message)) throw result.error;
      const saved = await bucket.download(path);
      if (saved.error || !saved.data) throw saved.error ?? new Error("回答の使用先を確かめられません");
      if ((JSON.parse(await saved.data.text()) as { memoryId: string }).memoryId !== memory.id) continue;
    }
    return { ...answer, title: trips.find(t => t.id === answer.memory_id)?.title ?? null } as RevisitAnswer;
  }
  return null;
}
