import "server-only";
import { z } from "zod";
import { getMemory, type MemoryRow } from "./memories";
import { pageAccess } from "./owners";
import { currentUser } from "./auth";
import { resolveIndexPageId } from "./home";
import { openedFromRemori } from "./remori";

// errorCode は、iPhoneアプリが文言ではなく種類で見分けるためのもの（PR #14 のCodexの提案4）。
export type ErrorCode = "SIGNED_OUT" | "MISSING" | "OTHER_OWNER" | "LOOSE_PAGE" | "WRONG_CODE" | "TOO_MANY" | "NOT_OPENED" | "UNLINKED" | "PAGE_USED" | "NO_ROOM" | "NOT_YET" | "ALREADY_BOUND" | "ALREADY_CONFIRMED" | "TRIP_CHANGED" | "CONFIRM_REQUIRED" | "DELETE_FAILED" | "INSIGHT_CHANGED";
export function jsonError(status: number, message: string, errorCode?: ErrorCode) {
  return Response.json(errorCode ? { error: message, errorCode } : { error: message }, { status });
}

// JSONとして送られたものだけを受け付ける（text/plain のフォーム送信などは外部サイトから送れてしまうため）。
export async function parseBody<T extends z.ZodType>(request: Request, schema: T) {
  const isJson = request.headers.get("content-type")?.split(";")[0].trim() === "application/json";
  const body = isJson ? await request.json().catch(() => null) : null;
  return schema.safeParse(body);
}

// 持ち主の端末からのリクエストだけを通す。通れば持ち主IDを返す。
export async function requireOwner(pageId: string): Promise<string | Response> {
  const access = await pageAccess(pageId);
  if (access.state === "missing") return jsonError(404, "このページは見つからないよ");
  if (access.state === "signedOut") return jsonError(401, "先にログインしてね");
  if (access.state === "loosePage") return jsonError(409, "このページは、まだ本に入っていないよ");
  if (access.state !== "owner") return jsonError(403, "この本は、持ち主しか開けないよ");
  if (!(await openedFromRemori())) return jsonError(403, "ぼくの底に、もう一度タッチしてね。", "NOT_OPENED");
  return access.ownerId;
}

// 写真選びには目次用IDだけを使う。実際のページIDは応答へ出さない。
export async function preparationPage(reference: string): Promise<{ pageId: string; ownerId: string } | Response> {
  const user = await currentUser();
  if (!user) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  if (!reference.startsWith("index_")) return jsonError(404, "この思い出は見つからないよ", "MISSING");
  const pageId = await resolveIndexPageId(user.id, reference);
  if (!pageId) return jsonError(404, "この思い出は見つからないよ", "MISSING");
  return { pageId, ownerId: user.id };
}

// ページに紐づく思い出を取得する。持ち主以外、またはまだ登録されていなければエラー。
export async function requireMemory(pageId: string, preparation = false): Promise<MemoryRow | Response> {
  if (preparation && pageId.startsWith("index_")) {
    const access = await preparationPage(pageId);
    if (access instanceof Response) return access;
    const memory = await getMemory(access.pageId, access.ownerId);
    if (!memory) return jsonError(404, "まだ思い出が登録されていないよ");
    if (!["registered", "collecting"].includes(memory.status)) return jsonError(403, "ぼくの底に、タッチしてね。", "NOT_OPENED");
    return memory;
  }
  const ownerId = await requireOwner(pageId);
  if (ownerId instanceof Response) return ownerId;
  const memory = await getMemory(pageId, ownerId);
  if (!memory) return jsonError(404, "まだ思い出が登録されていないよ");
  return memory;
}
