import type { HomeBook, HomeData } from './home';
import type { OwnerStatus } from './status';
import { withBookTitle } from './book-title';

// 端末のメモリだけに置く。目次と、30分のしるしが必要な振り返りを分ける。
export class HomeCache {
  private owner: string | null = null;
  private status: OwnerStatus | null = null;
  private home: { data: HomeData; token: string; expires: number } | null = null;
  private revision = 0;
  private titles = new Map<string, { title: string | null; revision: number; pending: boolean }>();
  private titleListeners = new Set<{ owner: string; changed: (id: string, title: string | null) => void }>();
  constructor(private now = Date.now) {}
  private select(owner: string) { if (this.owner !== owner) { this.clear(); this.owner = owner; } }
  readStatus(owner: string) { this.select(owner); return this.status; }
  writeStatus(owner: string, status: OwnerStatus) { this.select(owner); this.status = status; }
  readHome(owner: string, grant: { token: string; expires: number } | null) {
    this.select(owner);
    if (!grant || grant.expires <= this.now() || this.home?.token !== grant.token || this.home.expires <= this.now()) this.home = null;
    return this.home?.data ?? null;
  }
  writeHome(owner: string, data: HomeData | null, grant: { token: string; expires: number } | null) {
    this.select(owner);
    this.home = data && grant && grant.expires > this.now() ? { data, ...grant } : null;
  }
  titleRevision(owner: string) { this.select(owner); return this.revision; }
  titlePending(owner: string, id: string) { return this.owner === owner && this.titles.get(id)?.pending === true; }
  subscribeTitles(owner: string, changed: (id: string, title: string | null) => void) {
    const listener = { owner, changed }; this.titleListeners.add(listener);
    return () => { this.titleListeners.delete(listener); };
  }
  // 名前変更より前／変更中に始まった読み込みだけを補正。あとからの新しい読み込みはそのまま使う。
  mergeTitles<T extends { books: HomeBook[] }>(owner: string, data: T, started: number): T {
    if (this.owner !== owner) return data;
    let next = data;
    for (const [id, change] of this.titles) {
      if (change.pending || change.revision > started) next = withBookTitle(next, id, change.title);
    }
    return next;
  }
  beginBookTitle(owner: string, id: string, title: string | null) {
    this.select(owner);
    const change = { title, revision: ++this.revision, pending: true };
    this.titles.set(id, change);
    const apply = () => {
      if (this.status) this.status = withBookTitle(this.status, id, change.title);
      if (this.home) this.home = { ...this.home, data: withBookTitle(this.home.data, id, change.title) };
      // 送信中に画面を作り直した場合も、いま表示している画面へ成功／復元を伝える。
      for (const listener of this.titleListeners) if (listener.owner === owner) listener.changed(id, change.title);
    };
    apply();
    return (result: string | null) => {
      // ログアウト・別アカウント・同じ本の次の操作があれば古い完了は捨てる。
      if (this.owner !== owner || this.titles.get(id) !== change) return false;
      change.title = result; change.pending = false; change.revision = ++this.revision;
      apply(); return true;
    };
  }
  clear() { this.owner = null; this.status = null; this.home = null; this.titles.clear(); this.revision = 0; }
}
export const homeCache = new HomeCache();
