import type { CallApi } from './api';
import type { KeyValueStore } from './chunk-storage';
import { nameError } from './page';

export const validSelfName = (name: string) => nameError(name) === null;
export const saveSelfName = (api: CallApi, name: string, signal?: AbortSignal) => api('/api/owner/self-name', { method: 'POST', body: { name: name.trim() }, signal });

// 名前そのものは保存しない。同じ端末の同じアカウントに、案内を一度だけ出す。
export class SelfNamePrompts {
  private pending = new Map<string, Promise<boolean>>();
  constructor(private readonly storage: KeyValueStore) {}
  async claim(userId: string, selfName: string | null | undefined, signal?: AbortSignal): Promise<boolean> {
    // 未配信のサーバー（undefined）は、未設定（null）として扱わない。
    if (selfName !== null || signal?.aborted) return false;
    const previous = this.pending.get(userId);
    if (previous) { await previous; return this.claim(userId, selfName, signal); }
    const task = (async () => {
      const key = `remori.self-name-prompt.${userId}`;
      if (await this.storage.getItem(key) === 'shown' || signal?.aborted) return false;
      await this.storage.setItem(key, 'shown');
      if (signal?.aborted) { await this.storage.removeItem(key); return false; }
      return true;
    })();
    this.pending.set(userId, task);
    try { return await task; } finally { this.pending.delete(userId); }
  }
}
