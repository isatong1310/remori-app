import "server-only";
import { createHash } from "node:crypto";
import { supabase } from "./clients";
import { currentUser } from "./auth";
import { MAX_PAGES_PER_BOOK } from "./shelf-books";
export { MAX_PAGES_PER_BOOK } from "./shelf-books";

// 持ち主の見分け方：アカウントでログインし、REMORIの底のシールのコードを入れて本（セット）をつなぐ。
// コードはどの本にも使える1回きりの合言葉（link_codes）。梱包でREMORIと本の組み合わせを合わせなくてよい。
// 同じアカウントでつないだ本は、すべて同じ持ち主の本になる（記憶は1つ）。
// 2冊目の本（本だけの商品）はコードがなく、ログインした持ち主がタッチするとその人の本になる。
// 買い足しページはどの本にも属さずに出荷され、持ち主がタッチすると空きのある本に加わる。

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

// シールのコードは大文字8文字を2行（例「ACDE」「FHJK」。2026-10-11より前に作った試作の本の小文字12文字も、そのまま使える）。大文字小文字・ハイフン・空白の違いは無視する。
export const normalizeLinkCode = (code: string) => code.toLowerCase().replace(/[^a-z0-9]/g, "");

export type PageRow = { id: string; book_id: string | null; position: number | null };
export type BookRow = { id: string; owner_id: string | null; needs_code: boolean };

export type PageAccess =
  | { state: "missing" }
  | { state: "signedOut" }
  | { state: "loosePage"; page: PageRow; userId: string }
  | { state: "unlinked"; page: PageRow; book: BookRow; userId: string; email: string | null; firstBook: boolean }
  | { state: "otherOwner"; page: PageRow; book: BookRow }
  | { state: "owner"; page: PageRow; book: BookRow; ownerId: string };

export async function pageAccess(pageId: string): Promise<PageAccess> {
  const user = await currentUser();
  if (!user) return { state: "signedOut" };
  const { data: page, error } = await supabase
    .from("pages")
    .select("id, book_id, position, books(id, owner_id, needs_code)")
    .eq("id", pageId)
    .maybeSingle();
  if (error) throw error;
  if (!page) return { state: "missing" };

  const row: PageRow = { id: page.id, book_id: page.book_id, position: page.position };
  if (!page.books) return { state: "loosePage", page: row, userId: user.id };

  const book = page.books as unknown as BookRow;
  if (!book.owner_id) {
    // はじめての本か（まだ1冊も持っていない人）。コードなしの本で、はじめての人と2冊目の人とで言葉を変える。
    const { count, error: countError } = await supabase
      .from("books")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", user.id);
    if (countError) throw countError;
    return { state: "unlinked", page: row, book, userId: user.id, email: user.email, firstBook: (count ?? 0) === 0 };
  }
  if (book.owner_id !== user.id) return { state: "otherOwner", page: row, book };
  return { state: "owner", page: row, book, ownerId: user.id };
}

export async function ensureOwner(userId: string) {
  const { error } = await supabase.from("owners").upsert({ id: userId }, { ignoreDuplicates: true });
  if (error) throw error;
}

// コードの入力をまちがえられる回数（1時間あたり）。総当たりで他の人のコードを使われないようにする。
const LINK_FAILURES_PER_HOUR = 10;

export type LinkResult = "linked" | "wrongCode" | "tooMany" | "taken";

// 本をアカウントにつなぐ。REMORIつきのセットの本は、まだ使っていないシールのコードを1つ使う（どの本のコードでもよい）。
// コードのない本（2冊目）は、コードなしでつなぐ。
export async function linkBook(book: BookRow, userId: string, code: string | null): Promise<LinkResult> {
  await ensureOwner(userId);
  if (!book.needs_code) {
    // まだ誰のものでもない本だけを更新する（同時に2人がつないでも、先に書けた1人だけが持ち主になる）。
    const { data, error } = await supabase
      .from("books")
      .update({ owner_id: userId, linked_at: new Date().toISOString() })
      .eq("id", book.id)
      .is("owner_id", null)
      .eq("needs_code", false)
      .select("id");
    if (error) throw error;
    return data.length > 0 ? "linked" : "taken";
  }

  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count, error: countError } = await supabase
    .from("link_attempts")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("ok", false)
    .gte("created_at", since);
  if (countError) throw countError;
  if ((count ?? 0) >= LINK_FAILURES_PER_HOUR) return "tooMany";

  const normalized = code ? normalizeLinkCode(code) : "";
  let ok = false;
  if (normalized) {
    // コードを使うのと本をつなぐのを、DBの中で一度に行う（009_link_codes.sql）。
    const { data, error } = await supabase.rpc("link_book_with_code", {
      p_book: book.id,
      p_owner: userId,
      p_hash: sha256(normalized),
    });
    if (error) throw error;
    ok = data === true;
  }
  const { error: logError } = await supabase.from("link_attempts").insert({ user_id: userId, ok });
  if (logError) throw logError;
  return ok ? "linked" : "wrongCode";
}

// 買い足しページを、持ち主の本のうち空きのある一番古い本の、空いている一番小さいページ番号に加える。
// 結果は「加えた」「本を持っていない」「どの本も埋まっている」「同時にほかの人の本に入った」のどれか。
export async function attachLoosePage(pageId: string, ownerId: string): Promise<"attached" | "noBook" | "full" | "taken"> {
  const { data: books, error } = await supabase
    .from("books")
    .select("id, pages(position)")
    .eq("owner_id", ownerId)
    .eq("set_kind", "travel")
    .order("created_at", { ascending: true });
  if (error) throw error;
  if (books.length === 0) return "noBook";

  for (const book of books) {
    const used = new Set((book.pages as { position: number | null }[]).map((p) => p.position));
    for (let position = 1; position <= MAX_PAGES_PER_BOOK; position++) {
      if (used.has(position)) continue;
      // まだどの本にも属していないページだけを更新する。同じ番号が同時に埋まったら一意制約で失敗するので、次を試す。
      const { data: updated, error: updateError } = await supabase
        .from("pages")
        .update({ book_id: book.id, position })
        .eq("id", pageId)
        .is("book_id", null)
        .select("id");
      if (updateError?.code === "23505") continue;
      if (updateError) throw updateError;
      if (updated.length > 0) return "attached";
      // 0件なら、同時に別の操作でもう本に入った。自分の本に入ったときだけ「加えた」にする（ほかの人の本なら断る・10/18 Codexの見直し①）
      const { data: now, error: nowError } = await supabase.from("pages").select("books(owner_id)").eq("id", pageId).maybeSingle();
      if (nowError) throw nowError;
      const nowBook = now?.books as unknown as { owner_id: string | null } | null;
      return nowBook?.owner_id === ownerId ? "attached" : "taken";
    }
  }
  return "full";
}

// REMORIの呼び名（画面05）。まだ決めていなければ null。
export async function getRemoriName(ownerId: string): Promise<string | null> {
  const { data, error } = await supabase.from("owners").select("remori_name").eq("id", ownerId).maybeSingle();
  if (error) throw error;
  return data?.remori_name ?? null;
}

export async function setRemoriName(ownerId: string, name: string) {
  await ensureOwner(ownerId);
  const { error } = await supabase.from("owners").update({ remori_name: name }).eq("id", ownerId);
  if (error) throw error;
}

// 本人の名前（REMORIが本人を呼ぶ名前）。いちばん最初の設定で聞く（10/22 社長）。まだ聞いていない・列がまだないときは null
export async function getSelfName(ownerId: string): Promise<string | null> {
  const { data, error } = await supabase.from("owners").select("self_name").eq("id", ownerId).maybeSingle();
  if (error) return null;
  return (data as { self_name?: string | null } | null)?.self_name ?? null;
}

export async function setSelfName(ownerId: string, name: string) {
  await ensureOwner(ownerId);
  const { error } = await supabase.from("owners").update({ self_name: name }).eq("id", ownerId);
  if (error) throw error;
}

export type HomePage = {
  id: string;
  memoryId?: string | null;
  registeredAt?: string | null;
  position: number;
  title: string | null;
  placeName: string | null;
  status: string | null; // memories.status（まだ登録していなければ null）
  renderStatus?: string | null;
  photoPath: string | null;
  startDate: string | null;
  endDate: string | null;
  lat: number | null; // 旅の場所（プロフィールの旅の地図）
  lng: number | null;
};
export type HomeBook = { id: string; title: string | null; volume: number; pages: HomePage[]; appBook?: boolean };

// 持ち主の本と各ページの状態（画面06・07）。巻数は本をつないだ順。
export async function listOwnerBookPages(ownerId: string): Promise<HomeBook[]> {
  const { data: books, error } = await supabase
    .from("books")
    .select("id, title, label, linked_at, pages(id, position)")
    .eq("owner_id", ownerId)
    .order("linked_at", { ascending: true }).order("id", { ascending: true });
  if (error) throw error;

  const pageIds = books.flatMap((b) => b.pages.map((p) => p.id));
  const { data: memories, error: memoryError } = pageIds.length
    ? // 自分の本のページでも、旅が自分のものでなければ出さない（10/18 Codexの見直し①）
      await supabase.from("memories").select("id, page_id, created_at, title, place_name, place_lat, place_lng, status, start_date, end_date").in("page_id", pageIds).eq("owner_id", ownerId)
    : { data: [], error: null };
  if (memoryError) throw memoryError;

  const memoryByPage = new Map(memories.map((m) => [m.page_id, m]));

  return books.map((book, i) => ({
    id: book.id,
    title: book.title,
    appBook: book.label === "app:v1",
    volume: i + 1,
    pages: book.pages
      .map((p) => {
        const memory = memoryByPage.get(p.id);
        return {
          id: p.id,
          memoryId: memory?.id ?? null,
          registeredAt: memory?.created_at ?? null,
          position: p.position ?? 0,
          title: memory?.title ?? null,
          placeName: memory?.place_name ?? null,
          status: memory?.status ?? null,
          photoPath: null,
          startDate: memory?.start_date ?? null,
          endDate: memory?.end_date ?? null,
          lat: memory?.place_lat ?? null,
          lng: memory?.place_lng ?? null,
        };
      })
      .sort((a, b) => a.position - b.position),
  }));
}

// 写真・動画の進み具合は目次と結んだときにだけ加える。まとめはカードだけを読む。
export async function listOwnerBooks(ownerId: string): Promise<HomeBook[]> {
  const books = await listOwnerBookPages(ownerId);
  const pages = books.flatMap(book => book.pages);
  const memoryIds = pages.flatMap(page => page.memoryId ? [page.memoryId] : []);
  const { data: media, error: mediaError } = memoryIds.length
    ? await supabase.from("media").select("memory_id, storage_path, kind, taken_at")
      .in("memory_id", memoryIds).eq("kind", "photo").order("taken_at", { ascending: true, nullsFirst: false })
    : { data: [], error: null };
  if (mediaError) throw mediaError;
  const renderingIds = pages.flatMap(page => page.status === "simmering" && page.memoryId ? [page.memoryId] : []);
  const { data: jobs, error: jobsError } = renderingIds.length
    ? await supabase.from("render_jobs").select("memory_id, status").in("memory_id", renderingIds).order("created_at", { ascending: false })
    : { data: [], error: null };
  if (jobsError) throw jobsError;
  const firstPhoto = new Map<string, string>(), renderStatus = new Map<string, string>();
  for (const photo of media) if (!firstPhoto.has(photo.memory_id)) firstPhoto.set(photo.memory_id, photo.storage_path);
  for (const job of jobs) if (!renderStatus.has(job.memory_id)) renderStatus.set(job.memory_id, job.status);
  return books.map(book => ({ ...book, pages: book.pages.map(page => ({ ...page,
    photoPath: page.memoryId ? firstPhoto.get(page.memoryId) ?? null : null,
    renderStatus: page.memoryId ? renderStatus.get(page.memoryId) ?? null : null,
  })) }));
}
