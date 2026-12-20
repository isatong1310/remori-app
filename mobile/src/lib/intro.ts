import type { KeyValueStore } from './chunk-storage';

// はじめての説明（アプリを入れて最初の1回）を、この端末で見たか。名前やアカウントは保存しない
const KEY = 'remori.intro.seen';
export class IntroMemory {
  constructor(private readonly storage: KeyValueStore) {}
  async seen() { try { return await this.storage.getItem(KEY) === 'seen'; } catch { return true; } }
  async markSeen() { try { await this.storage.setItem(KEY, 'seen'); } catch { /* 記録できなくても先へ進める */ } }
}
