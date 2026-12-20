import { z } from "zod";
import { jsonError, parseBody } from "@/lib/server/api";
import { attachLoosePage, pageAccess } from "@/lib/server/owners";

// 旧データの未所属ページを、ログイン中の持ち主の本（空きのある一番古い本）に加える。
export async function POST(request: Request, ctx: RouteContext<"/api/p/[pageId]/attach">) {
  if (!(await parseBody(request, z.object({}))).success) return jsonError(400, "入力がおかしいみたい");
  const { pageId } = await ctx.params;
  const access = await pageAccess(pageId);
  if (access.state === "missing") return jsonError(404, "このページは見つからないよ");
  if (access.state === "signedOut") return jsonError(401, "先にログインしてね");
  if (access.state === "owner") return Response.json({ ok: true });
  if (access.state !== "loosePage") return jsonError(409, "このページは、もうアプリの中の本に入っているよ");

  const result = await attachLoosePage(pageId, access.userId);
  if (result === "noBook") return jsonError(409, "REMORIをアカウントにつないで、アプリで思い出を登録してね");
  if (result === "full") return jsonError(409, "きみの本は、どれも6ページ埋まっているみたい。次の思い出は、アプリで登録してね");
  if (result === "taken") return jsonError(409, "このページは、もうアプリの中の本に入っているよ");
  return Response.json({ ok: true });
}
