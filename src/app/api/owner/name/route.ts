import { z } from "zod";
import { jsonError, parseBody } from "@/lib/server/api";
import { currentUser } from "@/lib/server/auth";
import { setRemoriName } from "@/lib/server/owners";

// 1〜12文字（見た目の文字数）。前後の空白は除く。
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

// 持ち主がREMORIに付ける呼び名を決める。ブランド名（REMORI）は変わらない。
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return jsonError(401, "先にログインしてね");
  const parsed = await parseBody(request, NameSchema);
  if (!parsed.success) return jsonError(400, "12文字までの名前で、呼んでね。");
  await setRemoriName(user.id, parsed.data.name);
  return Response.json({ ok: true });
}
