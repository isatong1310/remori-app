import type { HomeBook } from "./owners";

export const MAX_PAGES_PER_BOOK = 6;

// 物理ページはタグ・権限確認のために残し、本棚・結ぶ・まとめだけを同じ登録順に詰める。
// 名前は巻数から引き直さず、同じ本IDに付いたものを使う。
export function packShelfBooks(books: HomeBook[]): HomeBook[] {
  // Postgresは秒の小数部を省略することがあるので、日時の文字列そのものでは比べない。
  const subsecond = (value?: string | null) => (value?.match(/\.(\d+)/)?.[1] ?? '').padEnd(6, '0');
  const trips = books.flatMap(book => book.pages).filter(page => page.status !== null)
    .sort((a, b) => (Date.parse(a.registeredAt ?? '') || 0) - (Date.parse(b.registeredAt ?? '') || 0)
      || subsecond(a.registeredAt).localeCompare(subsecond(b.registeredAt)) || a.id.localeCompare(b.id));
  // 空の旧本は除く。アプリの本は削除後もIDの順を保ち、後の本の名前を前へずらさない。
  const bindings = books.filter(book => book.appBook || book.pages.some(page => page.status !== null));
  return bindings.slice(0, Math.floor(trips.length / MAX_PAGES_PER_BOOK) + 1).map((book, i) => ({
    ...book, volume: i + 1,
    pages: trips.slice(i * MAX_PAGES_PER_BOOK, (i + 1) * MAX_PAGES_PER_BOOK)
      .map((page, position) => ({ ...page, position: position + 1 })),
  }));
}
