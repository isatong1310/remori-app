import { z } from "zod";
import { jsonError, parseBody } from "@/lib/server/api";
import { supabase } from "@/lib/server/clients";
import { logError } from "@/lib/server/log";

const PreregisterSchema = z.object({
  email: z.email().max(254),
  consent: z.literal(true),
  source: z
    .string()
    .regex(/^[a-z0-9_-]{1,40}$/i)
    .nullish(),
  // 人には見えない欄。中身があれば機械からの送信とみなし、保存せずに成功を返す
  website: z.string().max(200).optional(),
});

// 事前登録：メールアドレスを受け取る。すでに登録済みでも同じ返事にする（登録の有無を外に漏らさない）。
export async function POST(request: Request) {
  const parsed = await parseBody(request, PreregisterSchema);
  if (!parsed.success) return jsonError(400, "メールアドレスを確かめて、もう一度送ってね。");
  const { email, source, website } = parsed.data;
  if (website) return Response.json({ ok: true });

  const { error } = await supabase.from("preregistrations").insert({ email: email.trim(), source: source ?? null });
  if (error && error.code !== "23505") {
    logError("preregister failed", error);
    return jsonError(500, "うまく受け取れなかったみたい。少ししてから、もう一度送ってね。");
  }
  return Response.json({ ok: true });
}
