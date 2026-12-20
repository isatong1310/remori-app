import { createContext, useContext } from 'react';
import { router } from 'expo-router';

// ホーム内の旅は同じルートに載るので、URLだけでなく画面の状態も本棚へ戻す。
export const BookshelfNavigation = createContext<() => void>(() => router.replace('/?tab=books'));
export const useBookshelfNavigation = () => useContext(BookshelfNavigation);
