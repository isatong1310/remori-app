export type OpenGrant = { token: string; expiresAt: string };

// 永続化の依存を持たない。再起動・アカウント切替・ログアウトで失う。
export class OpenGrantMemory {
  private value: { token: string; expires: number; userId: string } | null = null;
  constructor(private readonly now = Date.now) {}
  accept(value: unknown, userId: string) {
    if (!value || typeof value !== 'object' || !('token' in value) || typeof value.token !== 'string' || !value.token || !('expiresAt' in value) || typeof value.expiresAt !== 'string') throw new Error('解錠を確かめられなかったよ。もう一度、タッチしてみてね。');
    const expires = Date.parse(value.expiresAt);
    if (!Number.isFinite(expires) || expires <= this.now()) throw new Error('REMORIの底に、もう一度タッチしてね。');
    this.value = { token: value.token, expires: Math.min(expires, this.now() + 30 * 60_000), userId };
  }
  read(userId: string) {
    if (!this.value || this.value.userId !== userId || this.value.expires <= this.now()) { this.clear(); return null; }
    return { ...this.value };
  }
  clear() { this.value = null; }
}
export const openGrantMemory = new OpenGrantMemory();
