import { z } from "zod";
import { currentUser } from "@/lib/server/auth";
import { jsonError, parseBody } from "@/lib/server/api";
import { deleteUnboundTrip } from "@/lib/server/delete-trip";

export async function DELETE(request: Request, ctx: RouteContext<"/api/trips/[tripId]">) {
  const user = await currentUser();
  if (!user) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  if (!(await parseBody(request, z.object({ confirm: z.literal(true) }))).success) {
    return jsonError(400, "消す前に、確かめてね。", "CONFIRM_REQUIRED");
  }
  const { tripId } = await ctx.params;
  try { return await deleteUnboundTrip(user.id, tripId); }
  catch { return jsonError(503, "思い出を消せなかったよ。少し待ってから、もう一度試してね。", "DELETE_FAILED"); }
}
