import "server-only";
import { mediaStorage } from "../storage";
import type { MemoryRow } from "../memories";
import { COMPANION_LABELS } from "@/lib/trip";
import { createMaterialBook, parseMaterialBook, type MaterialBook } from "./material-book";

// 会話・読み取り・編集が同じ一冊を読む。既存の表や列は増やさない。
const pathFor = (memoryId: string) => `${memoryId}/_materials.json`;
// 動画の冒頭にそのまま出す。素の 2026-08-26 ではなく、本人が読む形にする。
export function registeredWhen(start?: string | null, end?: string | null): string {
  const part = (value?: string | null) => /^(\d{4})-(\d{2})-(\d{2})/u.exec(value ?? "")?.slice(1).map(Number);
  const a = part(start), b = part(end);
  if (!a) return b ? `${b[0]}年${b[1]}月${b[2]}日` : "";
  const first = `${a[0]}年${a[1]}月${a[2]}日`;
  if (!b || (a[0] === b[0] && a[1] === b[1] && a[2] === b[2])) return first;
  return `${first}〜${a[0] !== b[0] ? `${b[0]}年` : ""}${a[0] !== b[0] || a[1] !== b[1] ? `${b[1]}月` : ""}${b[2]}日`;
}
export function registeredWho(companions: MemoryRow["companions"], note?: string | null): string {
  const label = companions === "solo" ? "ひとりで" : companions ? `${COMPANION_LABELS[companions]}と` : "";
  return [label, note?.trim()].filter(Boolean).join("・");
}
export const registeredBook = (memory: MemoryRow) => createMaterialBook(memory.id, {
  title: memory.title,
  who: registeredWho(memory.companions, memory.companions_note),
  where: memory.place_name ?? "",
  when: registeredWhen(memory.start_date, memory.end_date),
});

export async function loadMaterialBook(memoryId: string): Promise<MaterialBook | null> {
  const { data, error } = await mediaStorage.from("media").download(pathFor(memoryId));
  if (error) throw error;
  if (!data) return null;
  const value = JSON.parse(await data.text());
  return value?.version === 1 && value.memoryId === memoryId ? parseMaterialBook(value, memoryId) : null;
}

export async function saveMaterialBook(book: MaterialBook): Promise<void> {
  const { error } = await mediaStorage.from("media").upload(pathFor(book.memoryId), JSON.stringify(book), {
    contentType: "application/json", upsert: true,
  });
  if (error) throw error;
}
