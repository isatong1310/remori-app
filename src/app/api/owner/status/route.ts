import { jsonError } from "@/lib/server/api";
import { currentUser } from "@/lib/server/auth";
import { supabase } from "@/lib/server/clients";
import { homeBooks } from "@/lib/server/home";
import { getRemoriName, getSelfName } from "@/lib/server/owners";

// アプリのはじめの画面と「本」のタブが読む（REMORIの底にタッチしなくてよい・10/23 社長「下に本の場所を作ってそこで本を開けるようにする」）。
// 本の目次（写真・名前・日付・場所）と、本人の名前・REMORIをつないだか。旅の中身（動画と話したこと）は、これまでどおり本のページにタッチしたときだけ
export async function GET() {
  const user = await currentUser();
  if (!user) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  const [books, remoriName, selfName, remoris, insights] = await Promise.all([
    homeBooks(user.id),
    getRemoriName(user.id),
    getSelfName(user.id),
    supabase.from("remoris").select("id", { count: "exact", head: true }).eq("owner_id", user.id),
    // タッチ前は有無だけ。本文・材料・会話・生成IDは返さない（通知にも同じ区別を使う）。
    supabase.from("kizuki_talks").select("id", { count: "exact", head: true }).eq("owner_id", user.id).eq("seed->>kind", "insight").not("outcome->insight", "is", null),
  ]);
  if (remoris.error) return jsonError(500, "いまは読み込めなかったよ。少ししてからもう一度ためしてね");
  return Response.json(
    { bookCount: books.length, books, remoriName, selfName, hasRemori: (remoris.count ?? 0) > 0, hasInsight: !insights.error && (insights.count ?? 0) > 0 },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
