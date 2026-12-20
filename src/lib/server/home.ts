import "server-only";
import { listOwnerBooks } from "./owners";
import { packShelfBooks } from "./shelf-books";
export { packShelfBooks } from "./shelf-books";
import { signedViewUrls } from "./memories";
import { indexPageId } from "./auth-proof";

// 登録・写真選び・タッチ後の閲覧で使う逆引き。本人の目次からだけ探す。
export async function resolveIndexPageId(userId: string, index: string) {
  const books = await listOwnerBooks(userId);
  return books.flatMap(book => book.pages).find(page => indexPageId(userId, page.id) === index)?.id ?? null;
}

// ホームの本棚（目次：写真・名前・日付・場所。中身へのリンクは置かない）。ウェブの /home と、アプリの GET /api/home で同じものを使う。
// 呼ぶ前に openedFromRemori で、持ち主が少し前に自分のREMORIにタッチしたか確かめること。
export async function homeBooks(userId: string) {
  const books = packShelfBooks(await listOwnerBooks(userId));
  const paths = books.flatMap((b) => b.pages.map((p) => p.photoPath).filter((p): p is string => !!p));
  const urls = await signedViewUrls(paths);
  return books.map((b) => ({
    id: b.id,
    title: b.title,
    volume: b.volume,
    pages: b.pages.map((p) => ({
      id: indexPageId(userId, p.id),
      position: p.position,
      title: p.title,
      placeName: p.placeName,
      status: p.status,
      renderStatus: p.renderStatus ?? null,
      photo: p.photoPath ? (urls.get(p.photoPath) ?? null) : null,
      startDate: p.startDate,
      endDate: p.endDate,
      lat: p.lat,
      lng: p.lng,
    })),
  }));
}
