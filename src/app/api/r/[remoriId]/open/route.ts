import { z } from "zod";
import { jsonError, parseBody } from "@/lib/server/api";
import { remoriAccess, remoriOpenGrant } from "@/lib/server/remori";

// iPhoneアプリ用：持ち主が自分のREMORIの底をスキャンしたら、ホームを開くしるし（30分）を返す。
// ウェブは GET /r/{remoriId}/open が同じしるしを Cookie に置く。
export async function POST(request: Request, ctx: RouteContext<"/api/r/[remoriId]/open">) {
  const { remoriId } = await ctx.params;
  const parsed = await parseBody(request, z.object({}));
  if (!parsed.success) return jsonError(400, "もう一度ためしてね");
  const access = await remoriAccess(remoriId);
  if (access.state === "missing") return jsonError(404, "このREMORIは見つからないよ", "MISSING");
  if (access.state === "signedOut") return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  if (access.state === "unlinked") return jsonError(409, "このREMORIは、まだだれのものでもないよ", "UNLINKED");
  if (access.state === "otherOwner") return jsonError(403, "このREMORIは、別のアカウントにつながっているよ", "OTHER_OWNER");
  return Response.json(remoriOpenGrant(remoriId, access.ownerId));
}
