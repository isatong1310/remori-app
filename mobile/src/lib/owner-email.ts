import type { KeyValueStore } from './chunk-storage';

// この端末で、本かREMORIをつないだアカウントのメール（端末の中だけ）。
// 10/23 社長：1文字ちがうメールでログインして新しいアカウントができ、自分のREMORIが「ほかの人のREMORI」になった。ログインの画面とその画面で、前のメールを見せる
const KEY = 'remori.owner-email';
export const normalizeEmail = (email: string) => email.trim().toLowerCase();
export class OwnerEmailMemory {
  constructor(private readonly storage: KeyValueStore) {}
  async read() { try { return (await this.storage.getItem(KEY)) || null; } catch { return null; } }
  async remember(email: string) { if (!email.trim()) return; try { await this.storage.setItem(KEY, normalizeEmail(email)); } catch { /* 記録できなくても進める */ } }
}
