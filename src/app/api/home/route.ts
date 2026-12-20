import { jsonError } from "@/lib/server/api";
import { currentUser } from "@/lib/server/auth";
import { homeBooks } from "@/lib/server/home";
import { getRemoriName, getSelfName } from "@/lib/server/owners";
import { readOwnerReflection } from "@/lib/server/reflection";
import { openedFromRemori } from "@/lib/server/remori";
import { after } from "next/server";
import { kizukiHome } from "@/lib/server/kizuki/self";
import { makeInsight } from "@/lib/server/kizuki/insight";
import { rebuildOwnerNote } from "@/lib/server/cooking/memory-note";
import { ensureBookSummary, readBookSummary } from "@/lib/server/book-summary";
import { threadPhotos } from "@/lib/server/kizuki/thread-photos";

export const maxDuration = 120;

// iPhoneアプリのホーム（REMORIの底をスキャンしたあと30分だけ）。Authorization: Bearer と X-Remori-Open が要る。
// 中身はウェブの /home と同じ（本棚の目次・ぼくが覚えていること）。bookCount はPR #14のCodexの提案1。
export async function GET() {
  const user = await currentUser();
  if (!user) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  // 写真のURL・本棚・記憶ノートを読む前に判定する。
  if (!(await openedFromRemori())) return jsonError(403, "ぼくの底に、もう一度タッチしてね。", "NOT_OPENED");
  // kizuki：REMORIの底のたとえ話（docs/inner-design/kizuki.md）。表がまだない・読めないときは null（ホームは止めない）
  // selfName：本人の名前（いちばん最初の設定で聞く。まだなら null・アプリはそのとき聞く画面を出す）
  const [books, reflection, remoriName, selfName, kizuki] = await Promise.all([
    homeBooks(user.id),
    readOwnerReflection().catch(() => null),
    getRemoriName(user.id),
    getSelfName(user.id),
    kizukiHome(user.id).catch(() => null),
  ]);
  // 「いまのきみ」がまだない旅があれば、返事のあとで作る（次に開いたときに見える）
  if (kizuki && books.some((b) => b.pages.some((p) => p.status === "simmering" || p.status === "served"))) after(async () => {
    await rebuildOwnerNote(user.id);
    await makeInsight(user.id);
  });
  const completed = [...books].reverse().find(b => b.pages.length === 6 && b.pages.every(p => p.status === "served"));
  // 表が未導入・読み取り不可なら、準備中のカードも再試行も出さない。
  // 表を読めて本文だけがまだない場合に限り、まとめの準備を進める。
  const bookSummary = completed ? await readBookSummary(user.id, completed.id)
    .then(text => text === undefined ? null : { volume: completed.volume, text }).catch(() => null) : null;
  if (completed && bookSummary && !bookSummary.text) after(() => ensureBookSummary(user.id, completed.id).then(() => undefined));
  const withPhotos = kizuki ? { ...kizuki, thread: await threadPhotos(user.id, kizuki.thread).catch(() => kizuki.thread) } : null;
  return Response.json({ bookCount: books.length, books, reflection, remoriName, selfName, kizuki: withPhotos, bookSummary }, { headers: { "Cache-Control": "private, no-store" } });
}
