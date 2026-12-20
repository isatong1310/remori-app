import "server-only";
import { supabase } from "../clients";
import { signedViewUrls } from "../memories";
import type { ThreadTrip } from "./thread";

// 糸のIDは旅、目次のIDは署名されたページ。名前や日付で推測せず、本人の旅から写真を引く。
export async function threadPhotos(ownerId: string, trips: ThreadTrip[]) {
  const ids = trips.filter(trip => !trip.heavy).map(trip => trip.id);
  if (!ids.length) return trips.map(trip => ({ ...trip, photo: null }));
  const { data, error } = await supabase.from("memories")
    .select("id, media(storage_path, kind, taken_at)").eq("owner_id", ownerId).in("id", ids);
  if (error) throw error;
  const paths = new Map((data ?? []).map(row => {
    const photos = row.media.filter(media => media.kind === "photo")
      .sort((a, b) => (a.taken_at ?? "9999").localeCompare(b.taken_at ?? "9999"));
    return [row.id, photos[0]?.storage_path] as const;
  }));
  const urls = await signedViewUrls([...paths.values()].filter((path): path is string => !!path));
  return trips.map(trip => {
    const path = !trip.heavy && paths.get(trip.id);
    return { ...trip, photo: path ? urls.get(path) ?? null : null };
  });
}
