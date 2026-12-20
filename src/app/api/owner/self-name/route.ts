import { z } from "zod";
import { jsonError, parseBody } from "@/lib/server/api";
import { currentUser } from "@/lib/server/auth";
import { setSelfName } from "@/lib/server/owners";

// 本人の名前（REMORIが本人を呼ぶ名前）。いちばん最初の設定で、REMORIが「きみの名前を教えて」と聞く（10/22 社長「一番最初の段階で名前を聞けばいいと思う」）。
// REMORIの呼び名（/api/owner/name）と同じ決まり：見た目で1〜12文字、前後の空白は除く。あとから変えてもよい
const NameSchema = z.object({
  name: z
    .string()
    .trim()
    .refine((s) => {
      const length = [...new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(s)].length;
      // DBは40文字まで（絵文字の合成は見た目1文字でも長くなる）。両方に収まるものだけ受け付ける（10/22 Codexの最後の確認③）
      return length >= 1 && length <= 12 && [...s].length <= 40;
    }),
});

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  const parsed = await parseBody(request, NameSchema);
  if (!parsed.success) return jsonError(400, "12文字までの名前で、教えてね。");
  await setSelfName(user.id, parsed.data.name);
  return Response.json({ ok: true });
}
