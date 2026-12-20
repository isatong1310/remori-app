import type { HomeBook } from './home';

// まだ実体のない次の本は表示だけ。名前を変えるAPIへは送らない。
export const NEXT_BOOK_ID = 'next-book';
export function shelfBooks(books: HomeBook[]): HomeBook[] {
  const occupied = books.filter(book => book.pages.some(page => page.status !== null));
  const last = occupied.at(-1);
  if (last && last.pages.filter(page => page.status !== null).length < 6) return occupied;
  const next = books.find(book => !book.pages.some(page => page.status !== null));
  return [...occupied, next ?? { id: NEXT_BOOK_ID, title: null, volume: (last?.volume ?? 0) + 1, pages: [] }];
}

export const registeredTrips = (book: HomeBook) => book.pages.filter(page => page.status !== null).sort((a, b) => a.position - b.position);
