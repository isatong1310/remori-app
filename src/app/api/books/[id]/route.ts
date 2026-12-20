import { z } from "zod";
import { jsonError, parseBody } from "@/lib/server/api";
import { currentUser } from "@/lib/server/auth";
import { supabase } from "@/lib/server/clients";

// SQL 014のchar_lengthと同じUnicodeコードポイント数。改行・制御文字はtrim前に断る。
const TitleSchema = z.object({
  title: z.string()
    .refine(value => !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(value))
    .transform(value => value.trim())
    .refine(value => [...value].length >= 1 && [...value].length <= 12)
    .nullable(),
}).strict();

// 目次から変える名前なので、REMORIの解錠は要らない。持ち主の条件を更新自体に付ける。
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  const parsed = await parseBody(request, TitleSchema);
  if (!parsed.success) return Response.json({ error: "名前は12文字までで、1行にしてね。", errorCode: "INVALID_TITLE" }, { status: 400 });
  const { id } = await params;
  const { data, error } = await supabase.from("books")
    .update({ title: parsed.data.title }).eq("id", id).eq("owner_id", user.id)
    .select("id, title").maybeSingle();
  if (error) return Response.json({ error: "名前を変えられなかったよ。もう一度、試してね。", errorCode: "UPDATE_FAILED" }, { status: 500 });
  if (!data) return jsonError(404, "この本は見つからないよ", "MISSING");
  return Response.json({ id: data.id, title: data.title }, { headers: { "Cache-Control": "private, no-store" } });
}
