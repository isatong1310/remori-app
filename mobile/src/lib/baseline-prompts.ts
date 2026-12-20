import type { KeyValueStore } from './chunk-storage';

// 本人ごとに入口を一度だけ。答え自体は既存のbaseline APIが保つ。
export class BaselinePrompts {
  private seen = new Set<string>();
  private pending: Promise<unknown> = Promise.resolve();
  constructor(private store: KeyValueStore) {}
  claim(owner: string, eligible: boolean) {
    const run = async () => {
      if (!eligible) return false;
      const key = `remori.baseline-intro.${owner}`;
      if (this.seen.has(owner) || await this.store.getItem(key).catch(() => null)) return false;
      this.seen.add(owner);
      await this.store.setItem(key, 'shown').catch(() => undefined);
      return true;
    };
    const next = this.pending.then(run, run); this.pending = next.catch(() => undefined); return next;
  }
}
