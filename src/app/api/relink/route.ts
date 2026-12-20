import { z } from "zod";
import { jsonError, parseBody } from "@/lib/server/api";
import { currentUser } from "@/lib/server/auth";
import { relinkTrip } from "@/lib/server/relink";
import { openedFromRemori } from "@/lib/server/remori";
import { resolveIndexPageId } from "@/lib/server/home";

// 旧データの旅のつなぎ直し。REMORIの底にタッチして開いたあと（30分）だけ使える。
// fromPageIdは目次専用ID。REMORIを開いた本人の本から、サーバーの中だけで逆引きする。
const RelinkSchema = z.object({ fromPageId: z.string().regex(/^index_[A-Za-z0-9_-]{43}$/), toPageId: z.string().regex(/^[A-Za-z0-9_-]{6,128}$/) });

export async function POST(request: Request) {
  const parsed = await parseBody(request, RelinkSchema);
  if (!parsed.success) return jsonError(400, "入力がおかしいみたい");
  const user = await currentUser();
  if (!user) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  if (!(await openedFromRemori())) return jsonError(403, "ぼくの底に、もう一度タッチしてね。", "NOT_OPENED");

  const fromPageId = await resolveIndexPageId(user.id, parsed.data.fromPageId);
  if (!fromPageId) return jsonError(404, "そのときが見つからないよ。", "MISSING");
  const result = await relinkTrip(user.id, fromPageId, parsed.data.toPageId);
  switch (result.state) {
    case "relinked":
      return Response.json({ ok: true, title: result.title, position: result.position });
    case "samePage":
      return jsonError(400, "同じページだよ。つなぎ直す先のページを確かめてね。");
    case "tripMissing":
      return jsonError(404, "そのときが見つからないよ。", "MISSING");
    case "pageMissing":
      return jsonError(404, "このページは見つからないよ。", "MISSING");
    case "otherOwner":
      return jsonError(403, "このページは、ほかの人の思い出だよ。", "OTHER_OWNER");
    case "needsCode":
      return jsonError(409, "この思い出は、まだアカウントにつながっていないよ。REMORIの底にさわって、つながりを確かめてね。", "UNLINKED");
    case "noRoom":
      return jsonError(409, "このページを入れられる空きがないよ。アプリで本の目次を確かめてね。", "NO_ROOM");
    case "pageUsed":
      return jsonError(409, "このページには、もう別の思い出が入っているよ。", "PAGE_USED");
  }
}
