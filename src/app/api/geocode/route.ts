import { jsonError } from "@/lib/server/api";
import { currentUser } from "@/lib/server/auth";
import { nominatim } from "@/lib/server/nominatim";

export type GeocodeResult = { name: string; detail: string; lat: number; lng: number };

type NominatimItem = {
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
};

// 地名から候補の場所を探す（OpenStreetMap の Nominatim）。
// 利用規約：1秒1回まで（アプリ全体。nominatim.ts の鍵で守る）・アプリ名入りのUser-Agent必須・入力ごとの自動補完は禁止。
// 利用者が増えたら有料のジオコーディングAPIに切り替える。
// 呼べるのはログインした人だけ（旅の登録の画面からだけ使う。だれでも呼べると Nominatim の「アプリ全体で1秒1回」をこえる・10/18 Codexの見直し⑭）
export async function GET(request: Request) {
  if (!(await currentUser())) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  const q = new URL(request.url).searchParams.get("q")?.trim();
  if (!q || q.length > 80) return jsonError(400, "場所の名前を入れてね");

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", q);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "5");
  url.searchParams.set("accept-language", "ja");

  const items = (await nominatim(url)) as NominatimItem[] | null;
  if (!Array.isArray(items)) return jsonError(502, "地図のサービスにつながらなかったよ。少ししてからためしてね");
  const results: GeocodeResult[] = items.map((item) => ({
    name: item.name || item.display_name.split(",")[0],
    detail: item.display_name,
    lat: Number(item.lat),
    lng: Number(item.lon),
  }));
  return Response.json({ results });
}
