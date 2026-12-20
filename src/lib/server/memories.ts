import { mediaStorage } from "./storage";
import "server-only";
import { supabase } from "./clients";
import type { Companions, MemoryStatus, TripMode } from "@/lib/trip";
import { remoriOpenSeconds } from "./remori";

export type MemoryRow = {
  id: string;
  page_id: string;
  owner_id: string;
  title: string | null;
  start_date: string | null;
  end_date: string | null;
  mode: TripMode | null;
  companions: Companions | null;
  companions_note: string | null;
  place_name: string | null;
  place_lat: number | null;
  place_lng: number | null;
  status: MemoryStatus;
};

export type MediaRow = {
  id: string;
  kind: "photo" | "video";
  storage_path: string;
  taken_at: string | null;
  duration_sec: number | null;
  posted_to_sns: boolean;
  sort_order: number | null;
};

export const MEMORY_COLUMNS =
  "id, page_id, owner_id, title, start_date, end_date, mode, companions, companions_note, place_name, place_lat, place_lng, status";

// 持ち主のIDを渡すと、その人の旅だけを返す（ページが自分の本でも、旅がほかの人のものなら見せない・10/18 Codexの見直し①）
export async function getMemory(pageId: string, ownerId?: string): Promise<MemoryRow | null> {
  let query = supabase.from("memories").select(MEMORY_COLUMNS).eq("page_id", pageId);
  if (ownerId) query = query.eq("owner_id", ownerId);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data;
}

export async function listMedia(memoryId: string): Promise<MediaRow[]> {
  const { data, error } = await supabase
    .from("media")
    .select("id, kind, storage_path, taken_at, duration_sec, posted_to_sns, sort_order")
    .eq("memory_id", memoryId)
    // 写真メモ（prep）で付けた番号（sort_order）を最優先にする。同じ時刻に登録した写真は created_at が同じになり、
    // それだけだと並びが毎回変わって、REMORIが話す写真番号と実物がずれるため、最後に id で順番を固定する。
    .order("sort_order", { ascending: true, nullsFirst: false })
    .order("taken_at", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw error;
  return data;
}

// 非公開バケットのファイルを、一定時間だけ見られるURLにする。
export async function signedViewUrls(paths: string[], seconds = 60 * 60): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (paths.length === 0) return urls;
  const { data, error } = await mediaStorage.from("media").createSignedUrls(paths, seconds);
  if (error) throw error;
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
  }
  return urls;
}

// いちばん新しい動画の注文と、できていればその再生URL（dishes バケットの署名付きURL）。
// 動画に入れた本人の言葉（recipes.plan.quote）。「また出会う」で、あのとき話したことを添える
export async function savedQuote(memoryId: string): Promise<string | null> {
  const { data, error } = await supabase.from("recipes").select("plan").eq("memory_id", memoryId).maybeSingle();
  if (error) throw error;
  const quote = (data?.plan as { quote?: string } | null)?.quote;
  return quote ? quote : null;
}

export async function latestVideo(memoryId: string): Promise<{ status: string; url: string | null; progress: number | null; startedAt: string | null } | null> {
  const { data, error } = await supabase
    .from("render_jobs")
    .select("status, output_path, progress, updated_at")
    .eq("memory_id", memoryId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  if (data.status !== "done") return { status: data.status, url: null, progress: data.progress ?? null, startedAt: data.status === 'rendering' ? data.updated_at : null };
  if (!data.output_path) throw new Error("完成した動画を、いまは読み込めないよ。もう一度ためしてね");
  const seconds = await remoriOpenSeconds();
  if (!seconds) throw new Error("REMORIの底に、もう一度タッチしてね。");
  const { data: signed, error: signError } = await mediaStorage.from("dishes").createSignedUrl(data.output_path, seconds);
  // 再生URLの取得失敗を「まだ動画を作っている」に見せない。画面から読み直せるエラーにする。
  if (signError) throw signError;
  if (!signed?.signedUrl) throw new Error("完成した動画を、いまは読み込めないよ。もう一度ためしてね");
  return { status: data.status, url: signed.signedUrl, progress: 1, startedAt: null };
}
