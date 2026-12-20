import "server-only";
import { z } from "zod";
import { supabase } from "./clients";
import { sha256, MAX_PAGES_PER_BOOK } from "./owners";
import { indexPageId } from "./auth-proof";
import { acquireLock, releaseLock } from "./locks";
import { tripMode } from "@/lib/trip";

export const RegisterSchema = z.object({
  title: z.string().trim().min(1).max(60), startDate: z.iso.date(), endDate: z.iso.date(),
  companions: z.enum(["solo", "friends", "partner", "family", "other"]),
  companionsNote: z.string().trim().max(100).optional(), placeName: z.string().trim().min(1).max(80),
  placeLat: z.number().min(-90).max(90).nullable().optional(), placeLng: z.number().min(-180).max(180).nullable().optional(),
}).refine(v => v.startDate <= v.endDate, { message: "帰った日が出発日より前になっているよ" });

export function registrationValues(input: z.infer<typeof RegisterSchema>) {
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
  return { title: input.title, start_date: input.startDate, end_date: input.endDate,
    mode: tripMode(input.startDate, input.endDate), companions: input.companions, companions_note: input.companionsNote || null,
    place_name: input.placeName, place_lat: input.placeLat ?? null, place_lng: input.placeLng ?? null,
    status: input.endDate >= today ? "registered" : "collecting", updated_at: new Date().toISOString() };
}

// 同じ送信の再試行は同じページへ。実物のタグのIDと違い、生成したIDはサーバー内だけで扱う。
export async function registerAppTrip(ownerId: string, requestId: string, input: z.infer<typeof RegisterSchema>) {
  const pageId = `app_${indexPageId(`registration:${ownerId}`, requestId).slice(6)}`;
  const lockName = `register-${ownerId}`;
  const lock = await acquireLock(lockName, 120_000);
  if (!lock) return null;
  try {
    const existing = await supabase.from("pages").select("id, books(owner_id)").eq("id", pageId).maybeSingle();
    if (existing.error) throw existing.error;
    if (existing.data && (existing.data.books as unknown as { owner_id: string })?.owner_id !== ownerId) throw new Error("思い出の持ち主を確かめられません");
    // 旧本の旅も登録日時の上限に含める。ページの確保先はアプリの本だけ。
    const owned = await supabase.from("books").select("id, label, pages(id, position, created_at, memories(id, created_at))").eq("owner_id", ownerId).order("linked_at", { ascending: true }).order("id", { ascending: true });
    if (owned.error) throw owned.error;
    const previous = owned.data.flatMap(book => book.pages.flatMap(page => Array.isArray(page.memories) ? page.memories : page.memories ? [page.memories] : []))
      .reduce((latest, memory) => Math.max(latest, Date.parse(memory.created_at) || 0), 0);
    if (!existing.data) {
      const books = owned.data.filter(book => book.label === "app:v1");
      // ページ確保直後に関数が停止した場合の空席を回復する。旅があるページはFKでも削除できない。
      for (const item of books) {
        for (const page of [...item.pages]) {
          const hasMemory = Array.isArray(page.memories) ? page.memories.length > 0 : !!page.memories;
          const createdAt = Date.parse(page.created_at);
          if (hasMemory || !Number.isFinite(createdAt) || Date.now() - createdAt < 120_000) continue;
          const removed = await supabase.from("pages").delete().eq("id", page.id).eq("book_id", item.id).select("id");
          if (removed.error?.code === "23503") continue;
          if (removed.error) throw removed.error;
          if (removed.data?.length) item.pages = item.pages.filter(p => p.id !== page.id);
        }
      }
      let book = books.find(b => b.pages.length < MAX_PAGES_PER_BOOK);
      if (!book) {
        // 同時登録や途中停止でも同じ次巻を使う。一意制約が二重作成を止める。
        const id = `app_${sha256(ownerId)}_${books.length + 1}`;
        const created = await supabase.from("books").upsert({ id, owner_id: ownerId, label: "app:v1", needs_code: false, linked_at: new Date().toISOString() }, { onConflict: "id", ignoreDuplicates: true });
        if (created.error) throw created.error;
        book = { id, label: "app:v1", pages: [] };
      }
      const used = new Set(book.pages.map(p => p.position));
      const position = Array.from({ length: MAX_PAGES_PER_BOOK }, (_, i) => i + 1).find(p => !used.has(p));
      if (!position) throw new Error("ページを用意できません");
      const created = await supabase.from("pages").insert({ id: pageId, book_id: book.id, position });
      if (created.error) throw created.error;
    }
    // 応答だけ失った再送で、会話を始めた旅を登録時点へ戻さない。
    // 空席を使い直しても、新しい旅は目次の末尾へ。同じミリ秒の登録も前後を固定する。
    // 再送はignoreDuplicatesで既存の登録日時・進み具合を変えない。
    const createdAt = new Date(Math.max(Date.now(), previous + 1)).toISOString();
    const saved = await supabase.from("memories").upsert({ page_id: pageId, owner_id: ownerId, ...registrationValues(input), created_at: createdAt }, { onConflict: "page_id", ignoreDuplicates: true });
    if (saved.error) throw saved.error;
    return { tripId: indexPageId(ownerId, pageId) };
  } finally { await releaseLock(lockName, lock); }
}
