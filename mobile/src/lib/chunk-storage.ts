export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

// iOSの小さいKeychain値の上限にも収まるように分割する。
// 書き込みが途中で失敗しても、前のセッションを残す二つの領域を交互に使う。
export function chunkStorage(store: KeyValueStore): KeyValueStore {
  type Head = { slot: number; count: number };
  async function head(key: string): Promise<Head | null> {
    const raw = await store.getItem(key);
    if (!raw) return null;
    const h = JSON.parse(raw) as Head;
    if (![0, 1].includes(h.slot) || !Number.isInteger(h.count) || h.count < 1 || h.count > 1000) throw new Error('Invalid session storage');
    return h;
  }
  async function clearSlot(key: string, slot: number) {
    const count = Number(await store.getItem(`${key}.${slot}.count`));
    if (Number.isInteger(count) && count > 0 && count <= 1000) {
      for (let i = 0; i < count; i++) await store.removeItem(`${key}.${slot}.${i}`);
    }
    await store.removeItem(`${key}.${slot}.count`);
  }
  return {
    async getItem(key) {
      const h = await head(key);
      if (!h) return null;
      let value = '';
      for (let i = 0; i < h.count; i++) {
        const part = await store.getItem(`${key}.${h.slot}.${i}`);
        if (part === null) return null;
        value += part;
      }
      return value;
    },
    async setItem(key, value) {
      const previous = await head(key);
      const slot = previous?.slot === 0 ? 1 : 0;
      const characters = Array.from(value);
      const parts: string[] = [];
      for (let i = 0; i < characters.length; i += 400) parts.push(characters.slice(i, i + 400).join(''));
      if (!parts.length) parts.push('');
      if (parts.length > 1000) throw new Error('Session too large');
      await clearSlot(key, slot);
      await store.setItem(`${key}.${slot}.count`, String(parts.length));
      for (let i = 0; i < parts.length; i++) await store.setItem(`${key}.${slot}.${i}`, parts[i]);
      await store.setItem(key, JSON.stringify({ slot, count: parts.length }));
      if (previous) await clearSlot(key, previous.slot);
    },
    async removeItem(key) {
      await store.removeItem(key);
      await clearSlot(key, 0);
      await clearSlot(key, 1);
    },
  };
}
