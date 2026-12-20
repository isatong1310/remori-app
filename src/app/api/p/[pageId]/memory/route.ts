import { supabase } from "@/lib/server/clients";
import { getMemory } from "@/lib/server/memories";
import { jsonError, parseBody, requireOwner, preparationPage } from "@/lib/server/api";
import { RegisterSchema, registrationValues } from "@/lib/server/trip-registration";

// 旅の登録（旅行前の登録・旅行後の登録どちらも）。写真を選ぶ前までは何度でも直せる。
export async function POST(request: Request, ctx: RouteContext<"/api/p/[pageId]/memory">) {
  const { pageId: reference } = await ctx.params;
  const prep = reference.startsWith("index_") ? await preparationPage(reference) : null;
  if (prep instanceof Response) return prep;
  const pageId = prep?.pageId ?? reference;
  const ownerId = prep?.ownerId ?? await requireOwner(pageId);
  if (ownerId instanceof Response) return ownerId;

  const parsed = await parseBody(request, RegisterSchema);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? "入力を確かめてね");
  const input = parsed.data;

  const existing = await getMemory(pageId, ownerId);
  if (existing && !["registered", "collecting"].includes(existing.status)) {
    return jsonError(409, "もう振り返りが始まっているから、思い出の情報は変えられないよ");
  }

  const values = { page_id: pageId, owner_id: ownerId, ...registrationValues(input) };
  const status = values.status;
  // 読み取ったあとで振り返りに進んだ旅を、古い保存操作で前の段階へ戻さない。
  const { data, error } = existing
    ? await supabase.from("memories").update(values).eq("id", existing.id).eq("status", existing.status).select("id")
    : await supabase.from("memories").insert(values).select("id");
  if (error?.code === "23505" || (!error && data?.length === 0)) {
    return jsonError(409, "もう振り返りが始まっているから、思い出の情報は変えられないよ");
  }
  if (error) return jsonError(500, "うまく受け取れなかったよ。もう一度ためしてね");

  return Response.json({ status });
}
