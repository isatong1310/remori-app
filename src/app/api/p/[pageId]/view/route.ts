import { jsonError, preparationPage } from "@/lib/server/api";
import { getMemory, listMedia, signedViewUrls } from "@/lib/server/memories";
import { getRemoriName, pageAccess } from "@/lib/server/owners";
import { ownerPageContent } from "@/lib/server/page-content";
import { openedFromRemori } from "@/lib/server/remori";

const noStore = { headers: { "Cache-Control": "private, no-store" } };

// iPhoneアプリで本のページをスキャンしたとき：だれの本か（state）と、持ち主なら中身。中身はウェブの /p/{pageId} と同じ。
// state：owner（持ち主）／unlinked（まだだれのものでもない）／needsCode（シールのコードが要る本）／otherOwner（ほかの人の本）／loosePage（本に入っていない買い足しページ）。
// PR #14のCodexの提案2。ページが無いときは404、ログインしていなければ401。
export async function GET(_request: Request, ctx: RouteContext<"/api/p/[pageId]/view">) {
  const { pageId } = await ctx.params;
  if (pageId.startsWith("index_")) {
    const access = await preparationPage(pageId);
    if (access instanceof Response) return access;
    const memory = await getMemory(access.pageId, access.ownerId);
    if (!memory) return jsonError(404, "この思い出は見つからないよ", "MISSING");
    if (!["registered", "collecting"].includes(memory.status)) {
      if (!(await openedFromRemori())) return jsonError(403, "ぼくの底に、タッチしてね。", "NOT_OPENED");
      const content = await ownerPageContent(access.pageId, access.ownerId);
      return Response.json({ state: "owner", page: { id: access.pageId, position: null }, remoriName: await getRemoriName(access.ownerId), ...content }, noStore);
    }
    const rows = await listMedia(memory.id);
    const urls = await signedViewUrls(rows.map(r => r.storage_path));
    // page_id / owner_id / memory.id を含むDB行をそのまま返さない。
    const { title, start_date, end_date, companions, companions_note, place_name, place_lat, place_lng, mode, status } = memory;
    return Response.json({ state: "owner", page: { id: pageId, position: null }, remoriName: await getRemoriName(access.ownerId),
      memory: { title, start_date, end_date, companions, companions_note, place_name, place_lat, place_lng, mode, status },
      media: rows.map(r => ({ id: r.id, kind: r.kind, url: urls.get(r.storage_path) ?? "", takenAt: r.taken_at, durationSec: r.duration_sec })),
      chat: [], video: null, quote: null, summary: null }, noStore);
  }
  const access = await pageAccess(pageId);
  if (access.state === "missing") return jsonError(404, "このページは見つからないよ", "MISSING");
  if (access.state === "signedOut") return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  if (access.state === "loosePage") return Response.json({ state: "loosePage" }, noStore);
  if (access.state === "otherOwner") return Response.json({ state: "otherOwner" }, noStore);
  if (access.state === "unlinked") return Response.json({ state: access.book.needs_code ? "needsCode" : "unlinked", firstBook: access.firstBook }, noStore);
  if (!(await openedFromRemori())) return jsonError(403, "ぼくの底に、もう一度タッチしてね。", "NOT_OPENED");
  const [remoriName, content] = await Promise.all([getRemoriName(access.ownerId), ownerPageContent(pageId, access.ownerId)]);
  return Response.json({ state: "owner", page: { id: pageId, position: access.page.position }, remoriName, ...content }, noStore);
}
