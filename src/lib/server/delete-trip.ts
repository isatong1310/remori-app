import "server-only";
import { supabase } from "./clients";
import { mediaStorage } from "./storage";
import { resolveIndexPageId } from "./home";
import { jsonError } from "./api";

const unbound = ["registered", "collecting", "cooking", "simmering"];

export async function deleteUnboundTrip(ownerId: string, reference: string) {
  const pageId = reference.startsWith("index_") ? await resolveIndexPageId(ownerId, reference) : reference;
  if (!pageId) return jsonError(404, "この思い出は見つからないよ", "MISSING");
  // 持ち主の条件で読む。他人の旅の存在や状態を返さない。
  const { data: memory, error } = await supabase.from("memories").select("id,status").eq("page_id", pageId).eq("owner_id", ownerId).maybeSingle();
  if (error) throw error;
  if (!memory) return jsonError(404, "この思い出は見つからないよ", "MISSING");
  if (!unbound.includes(memory.status)) return jsonError(409, "結んだ思い出は消せないよ", "ALREADY_BOUND");
  // 行を消した後の障害でも再試行できるよう、先に削除依頼を残す。
  const { error: erasureError } = await mediaStorage.markErasure(memory.id);
  if (erasureError) throw erasureError;
  // 読んだ後に別端末で結ばれても消さない。状態の確認と削除は同じSQLで行う。
  const { data: deleted, error: deleteError } = await supabase.from("memories").delete()
    .eq("id", memory.id).eq("owner_id", ownerId).in("status", unbound).select("id");
  if (deleteError) throw deleteError;
  if (!deleted?.length) return jsonError(409, "思い出の状態が変わったよ。もう一度、開いて確かめてね。", "TRIP_CHANGED");
  // 条件つきDELETEが成功した場合だけ、旧コピーもS3の版も消す。
  await mediaStorage.eraseTrip(memory.id);
  return Response.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
}
