import "server-only";
import { supabase } from "./clients";
import { attachLoosePage, linkBook, pageAccess } from "./owners";

// 本をなくしたときのつなぎ直し（2026-10-17 社長「なくした時用」、docs/app.md）。
// 旅（memories）を、なくした本のページから新しいページへ移す。写真・会話・動画・記録カードは旅（memory_id）についているので一緒に移る。
// 前のページは空のページに戻る（旅は開かなくなる）。DBの形は変えない。
// 入口はREMORIの底にタッチして開いたホームだけ（呼ぶ側で openedFromRemori を確かめる）。REMORIが持ち主のしるしになる。

export type RelinkResult =
  | { state: "relinked"; title: string | null; position: number | null }
  | { state: "samePage" }
  | { state: "tripMissing" } // 選んだ旅がない・自分の旅ではない
  | { state: "pageMissing" }
  | { state: "otherOwner" } // 新しいページが、ほかの人の本
  | { state: "needsCode" } // シールのコードが要る本。先にその本を自分のものにしてもらう
  | { state: "noRoom" } // 買い足しページを加えられる本がない
  | { state: "pageUsed" }; // 新しいページに、もう旅が入っている

export async function relinkTrip(userId: string, fromPageId: string, toPageId: string): Promise<RelinkResult> {
  if (fromPageId === toPageId) return { state: "samePage" };

  const { data: memory, error } = await supabase
    .from("memories")
    .select("id, title, owner_id")
    .eq("page_id", fromPageId)
    .maybeSingle();
  if (error) throw error;
  if (!memory || memory.owner_id !== userId) return { state: "tripMissing" };

  // 新しいページを、この人の本のページにする（まだだれのものでもない本・買い足しページなら、ここでつなぐ）
  const access = await pageAccess(toPageId);
  if (access.state === "missing") return { state: "pageMissing" };
  if (access.state === "signedOut" || access.state === "otherOwner") return { state: "otherOwner" };
  if (access.state === "unlinked") {
    if (access.book.needs_code) return { state: "needsCode" };
    if ((await linkBook(access.book, userId, null)) !== "linked") return { state: "otherOwner" };
  }
  if (access.state === "loosePage") {
    const attached = await attachLoosePage(toPageId, userId);
    if (attached === "taken") return { state: "otherOwner" };
    if (attached !== "attached") return { state: "noRoom" };
  }
  // つないだあとで、もう一度「この人の本のページか」を確かめてから移す（同時にほかの人がつないだときに、旅をその人の本へ移さない・10/18 Codexの見直し①）
  if (access.state !== "owner") {
    const now = await pageAccess(toPageId);
    if (now.state !== "owner" || now.ownerId !== userId) return { state: "otherOwner" };
  }

  const { data: used, error: usedError } = await supabase.from("memories").select("id").eq("page_id", toPageId).maybeSingle();
  if (usedError) throw usedError;
  if (used) return { state: "pageUsed" };

  // 前のページにあるときだけ移す（同時に2回押しても1回だけ）。新しいページに先に旅が入ったら、一意の制約で断られる
  const { data: moved, error: moveError } = await supabase
    .from("memories")
    .update({ page_id: toPageId, updated_at: new Date().toISOString() })
    .eq("id", memory.id)
    .eq("page_id", fromPageId)
    .eq("owner_id", userId)
    .select("id");
  if (moveError) {
    if (moveError.code === "23505") return { state: "pageUsed" };
    throw moveError;
  }
  if (!moved?.length) return { state: "tripMissing" };

  const { data: page } = await supabase.from("pages").select("position").eq("id", toPageId).maybeSingle();
  return { state: "relinked", title: memory.title ?? null, position: page?.position ?? null };
}
