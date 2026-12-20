import { AppEntry } from '../../features/app-entry';

// 本の目次も同じ認証・キャッシュ・下のタブを使う。戻ると押す前の本棚へ。
export default function BookRoute() {
  return <AppEntry initialTab="books" />;
}
