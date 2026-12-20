import { z } from "zod";
import { jsonError, parseBody } from "@/lib/server/api";
import { linkBook, pageAccess } from "@/lib/server/owners";

const LinkSchema = z.object({ code: z.string().trim().min(1).max(40).nullable() });

// 旧データの本をログイン中のアカウントにつなぐ。必要な場合だけ底のシールのコードを確かめる。
export async function POST(request: Request, ctx: RouteContext<"/api/p/[pageId]/link">) {
  const { pageId } = await ctx.params;
  const access = await pageAccess(pageId);
  if (access.state === "missing") return jsonError(404, "このページは見つからないよ", "MISSING");
  if (access.state === "signedOut") return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  if (access.state === "owner") return Response.json({ ok: true });
  if (access.state === "otherOwner") return jsonError(409, "この思い出は、別のアカウントにつながっているよ", "OTHER_OWNER");
  if (access.state === "loosePage") return jsonError(409, "このページは、まだアプリの中の本に入っていないよ", "LOOSE_PAGE");

  const parsed = await parseBody(request, LinkSchema);
  if (!parsed.success) return jsonError(400, "コードを入れてね");
  const result = await linkBook(access.book, access.userId, parsed.data.code);
  if (result === "tooMany") return jsonError(429, "コードのまちがいが続いたよ。1時間ほどしてから、もう一度ためしてね", "TOO_MANY");
  if (result === "taken") return jsonError(409, "この思い出は、別のアカウントにつながっているよ", "OTHER_OWNER");
  if (result === "wrongCode") return jsonError(403, "コードが合わないみたい。REMORIの底のシールをもう一度見てね", "WRONG_CODE");
  return Response.json({ ok: true });
}
