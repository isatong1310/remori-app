import { currentUser } from "@/lib/server/auth";
import { jsonError } from "@/lib/server/api";
import { resolveIndexPageId } from "@/lib/server/home";
import { openedFromRemori } from "@/lib/server/remori";

export async function POST(_request: Request, ctx: RouteContext<"/api/trips/[tripId]/open">) {
  const user = await currentUser();
  if (!user) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  if (!(await openedFromRemori())) return jsonError(403, "ぼくの底に、タッチしてね。", "NOT_OPENED");
  const { tripId } = await ctx.params;
  const pageId = await resolveIndexPageId(user.id, tripId);
  if (!pageId) return jsonError(404, "この思い出は見つからないよ", "MISSING");
  return Response.json({ pageId }, { headers: { "Cache-Control": "private, no-store" } });
}
