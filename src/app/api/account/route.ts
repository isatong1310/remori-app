import { z } from "zod";
import { deleteOwnerAccount } from "@/lib/server/account";
import { jsonError, parseBody } from "@/lib/server/api";
import { authClient, currentUser } from "@/lib/server/auth";
import { logError } from "@/lib/server/log";

// アカウントを消す（アプリの「アカウントを消す」と、ウェブの消し方のページから）。本文は {"confirm": true} だけ。
// ウェブは cookie、アプリは Authorization: Bearer。消したあと、ウェブはこの端末のログインも切る。
export async function DELETE(request: Request) {
  const parsed = await parseBody(request, z.object({ confirm: z.literal(true) }));
  if (!parsed.success) return jsonError(400, "もう一度ためしてね");
  const user = await currentUser();
  if (!user) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  try {
    await deleteOwnerAccount(user.id);
  } catch (error) {
    logError(`アカウントを消す途中で失敗 ${user.id}`, error);
    return jsonError(500, "途中で止まってしまったよ。少ししてから、もう一度ためしてね");
  }
  if (!request.headers.get("authorization")) {
    // ウェブ：この端末の cookie のログインを切る（サーバーのアカウントはもう無い）
    await (await authClient()).auth.signOut({ scope: "local" }).catch(() => undefined);
  }
  return Response.json({ ok: true });
}
