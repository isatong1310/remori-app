import { ApiError, type CallApi } from './api';
import type { HomeBook } from './home';

export const DEFAULT_BOOK_TITLE = '思い出の本';
export const bookTitle = (book: Pick<HomeBook, 'title'>) => book.title ?? DEFAULT_BOOK_TITLE;
export const titleFailure = '名前を変えられなかったよ。もう一度、試してね。';
// SQL 014と同じ数え方。絵文字のサロゲートペアを途中で切らない。
export const bookTitleInput = (value: string) => [...value.replace(/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/gu, '')].slice(0, 12).join('');
export const normalizeBookTitle = (value: string) => value.trim() || null;
export type RenameBook = (id: string, title: string | null) => Promise<void>;

export async function updateBookTitle(api: CallApi, id: string, title: string | null) {
  const value = await api<unknown>(`/api/books/${id}`, { method: 'PATCH', body: { title } });
  if (!value || typeof value !== 'object' || !('id' in value) || value.id !== id || !('title' in value)
    || (value.title !== null && (typeof value.title !== 'string' || !value.title || bookTitleInput(value.title) !== value.title || value.title.trim() !== value.title))) {
    throw new ApiError(titleFailure, 502);
  }
  return value.title as string | null;
}

export function withBookTitle<T extends { books: HomeBook[] }>(data: T, id: string, title: string | null): T {
  return { ...data, books: data.books.map(book => book.id === id ? { ...book, title } : book) };
}
