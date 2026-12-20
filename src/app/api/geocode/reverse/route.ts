import { jsonError } from "@/lib/server/api";
import { currentUser } from "@/lib/server/auth";
import { nominatim } from "@/lib/server/nominatim";

type NominatimReverse = {
  name?: string;
  address?: Record<string, string>;
};

const LOCAL_KEYS = ["tourism", "attraction", "leisure", "natural", "amenity", "historic", "suburb", "neighbourhood", "quarter", "hamlet"];
const AREA_KEYS = ["city", "town", "village", "county", "state", "country"];

// 地図でピンを立てた場所の名前を調べる（OpenStreetMap の Nominatim）。
// 利用規約：1秒1回まで（アプリ全体。nominatim.ts の鍵で守る）・アプリ名入りのUser-Agent必須。ピンを置いたときだけ呼ぶ。
// 呼べるのはログインした人だけ（geocode/route.ts と同じ・10/18 Codexの見直し⑭）
export async function GET(request: Request) {
  if (!(await currentUser())) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  const params = new URL(request.url).searchParams;
  const lat = Number(params.get("lat"));
  const lng = Number(params.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return jsonError(400, "場所がわからなかったよ");
  }

  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lng));
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("zoom", "16");
  url.searchParams.set("accept-language", "ja");

  const item = (await nominatim(url)) as NominatimReverse | null;
  if (!item || typeof item !== "object") return jsonError(502, "地図のサービスにつながらなかったよ");
  const address = item.address ?? {};
  const area = AREA_KEYS.map((k) => address[k]).find(Boolean);
  // 「由比ガ浜一丁目」のような番地までは要らないので、丁目を落とす
  const local = (item.name || LOCAL_KEYS.map((k) => address[k]).find(Boolean))?.replace(/[0-9０-９一二三四五六七八九十]+丁目$/, "") || undefined;
  const name = local && area && !local.includes(area) ? `${area}・${local}` : (local ?? area ?? null);
  return Response.json({ name });
}
