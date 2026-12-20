import "server-only";
import { supabase } from "./clients";
import { currentUser } from "./auth";
import { openedFromRemori } from "./remori";
import { reflectionView, type ReflectionView } from "../reflection";
import { loadHypothesisNote } from "./cooking/hypothesis-note";
import { boundedNote } from "./cooking/memory-layers";

// 持ち主を引数で受け取らず、REMORIから開いた本人の記録だけを読む。書き込み・AI呼び出しはしない。
export async function readOwnerReflection(): Promise<ReflectionView | null> {
  if (!(await openedFromRemori())) return null;
  const user = await currentUser();
  if (!user) return null;
  const [note, cards] = await Promise.all([
    loadHypothesisNote(user.id),
    supabase.from("trip_cards")
      .select("memory_id, confirmed_self:card->confirmed_self, memories!inner(title, start_date, owner_id, status)")
      .eq("memories.owner_id", user.id)
      .in("memories.status", ["simmering", "served"]),
  ]);
  if (cards.error) throw new Error("記憶ノートを読み込めませんでした");
  return reflectionView(boundedNote(note), cards.data ?? []);
}
