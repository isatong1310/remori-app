import { z } from "zod";
import { jsonError, parseBody } from "@/lib/server/api";
import { linkRemori, remoriAccess } from "@/lib/server/remori";

// REMORIをログイン中のアカウントにつなぐ（コードなし。最初に押した人のものになる）。
export async function POST(request: Request, ctx: RouteContext<"/api/r/[remoriId]/link">) {
  const { remoriId } = await ctx.params;
  const access = await remoriAccess(remoriId);
  if (access.state === "missing") return jsonError(404, "このREMORIは見つからないよ", "MISSING");
  if (access.state === "signedOut") return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  if (access.state === "owner") return Response.json({ ok: true });
  if (access.state === "otherOwner") return jsonError(409, "このREMORIは、別のアカウントにつながっているよ", "OTHER_OWNER");

  const parsed = await parseBody(request, z.object({}));
  if (!parsed.success) return jsonError(400, "もう一度ためしてね");
  if (!(await linkRemori(remoriId, access.userId))) return jsonError(409, "このREMORIは、別のアカウントにつながっているよ", "OTHER_OWNER");
  return Response.json({ ok: true });
}
