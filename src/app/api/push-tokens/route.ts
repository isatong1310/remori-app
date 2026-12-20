import { z } from "zod";
import { currentUser } from "@/lib/server/auth";
import { jsonError, parseBody } from "@/lib/server/api";
import { supabase } from "@/lib/server/clients";

const token = z.string().max(256).regex(/^(ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]+\]$/);
const registration = z.object({ token, platform: z.enum(["ios", "android"]) }).strict();
const removal = z.object({ token }).strict();

async function change(request: Request, remove: boolean) {
  // cookieだけでは通さない。通常APIと同じ2段階認証も currentUser で確かめる。
  if (!/^Bearer\s+\S+$/i.test(request.headers.get("authorization")?.trim() ?? "")) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  const user = await currentUser();
  if (!user) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  const parsed = await parseBody(request, remove ? removal : registration);
  if (!parsed.success) return jsonError(400, "もう一度ためしてね");
  try {
    const result = remove
      ? await supabase.from("push_tokens").delete().eq("token", parsed.data.token).eq("owner_id", user.id)
      : await supabase.from("push_tokens").upsert({ ...parsed.data, owner_id: user.id, updated_at: new Date().toISOString() }, { onConflict: "token" });
    if (result.error) throw new Error("通知の宛先を更新できませんでした");
    return Response.json({ ok: true });
  } catch {
    // DBのエラーに宛先が含まれることがあるため、その内容はログへ出さない。
    return jsonError(500, "つながりが、少し途切れたみたい。もう一度ためしてね。");
  }
}
export function POST(request: Request) { return change(request, false); }
export function DELETE(request: Request) { return change(request, true); }
