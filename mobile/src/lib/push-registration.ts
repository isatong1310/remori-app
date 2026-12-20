import type { CallApi } from './api';
import type { KeyValueStore } from './chunk-storage';

export type PushDevice = {
  platform: 'ios' | 'android' | null;
  permission: () => Promise<boolean>;
  request: () => Promise<boolean>;
  token: () => Promise<string>;
  dismiss: () => Promise<void>;
};

// 端末の許可だけで登録しない。本人がこのアプリで「いい」と答えたことも必要。
export class PushRegistration {
  private owner: string | null = null;
  private revision = 0;
  private pending: Promise<unknown> = Promise.resolve();
  private leaving = false;
  private asking = new Set<string>();
  constructor(private store: KeyValueStore, private device: PushDevice) {}
  setOwner(owner: string | null) { if (owner !== this.owner) { this.owner = owner; this.revision++; } }
  private key(owner: string) { return `remori.push.choice.${owner}`; }
  private serial<T>(run: () => Promise<T>): Promise<T> {
    const next = this.pending.then(run, run);
    this.pending = next.catch(() => undefined);
    return next;
  }
  ask(owner: string) {
    return this.serial(async () => {
      if (!this.device.platform || this.owner !== owner || this.leaving) return false;
      if (this.asking.has(owner)) return false;
      const choice = await this.store.getItem(this.key(owner));
      // 旧版のaskedも未回答。表示しただけでは選択を消費しない。
      if (choice === 'yes' || choice === 'no') return false;
      this.asking.add(owner);
      return this.owner === owner && !this.leaving;
    });
  }
  releaseAsk(owner: string) { this.asking.delete(owner); }
  choose(owner: string, yes: boolean, api: CallApi) {
    const revision = this.revision;
    return this.serial(async () => {
      if (this.owner !== owner || revision !== this.revision || this.leaving) return;
      // 宛先の解除が失敗したときは「オフ」を保存せず、設定から再試行できるようにする。
      if (!yes) await this.remove(owner, api);
      if (this.owner !== owner || revision !== this.revision || this.leaving) return;
      await this.store.setItem(this.key(owner), yes ? 'yes' : 'no');
      this.releaseAsk(owner);
      if (this.owner !== owner || revision !== this.revision || this.leaving) return;
      if (!yes) return;
      const allowed = await this.device.request();
      if (this.owner !== owner || revision !== this.revision || this.leaving) return;
      if (!allowed) { await this.remove(owner, api); return; }
      await this.register(owner, revision, api);
    });
  }
  async status(owner: string) {
    if (!this.device.platform || this.owner !== owner || this.leaving) return 'unavailable' as const;
    const choice = await this.store.getItem(this.key(owner));
    if (choice !== 'yes') return choice === 'no' ? 'off' as const : 'unanswered' as const;
    return await this.device.permission() ? 'on' as const : 'blocked' as const;
  }
  sync(owner: string, api: CallApi) {
    const revision = this.revision;
    return this.serial(async () => {
      if (!this.device.platform || this.owner !== owner || revision !== this.revision || this.leaving) return;
      if (await this.store.getItem(this.key(owner)) !== 'yes') return;
      if (await this.device.permission()) await this.register(owner, revision, api);
      else await this.remove(owner, api);
    });
  }
  private async register(owner: string, revision: number, api: CallApi) {
    const token = await this.device.token();
    if (this.owner !== owner || revision !== this.revision || this.leaving) return;
    const old = await this.store.getItem(`remori.push.token.${owner}`);
    if (old && old !== token) await this.remove(owner, api);
    // POSTの返答だけ失われても、ログアウトで解除できるよう先に端末へ控える。
    await this.store.setItem(`remori.push.token.${owner}`, token);
    if (this.owner !== owner || revision !== this.revision || this.leaving) return;
    await api('/api/push-tokens', { method: 'POST', body: { token, platform: this.device.platform } });
  }
  private async remove(owner: string, api: CallApi) {
    const key = `remori.push.token.${owner}`, token = await this.store.getItem(key);
    if (!token) return;
    await api('/api/push-tokens', { method: 'DELETE', body: { token } });
    await this.store.removeItem(key);
  }
  async logout(owner: string, api: CallApi) {
    this.revision++; // 許可の返事やトークン取得が遅れても、ログアウト後に登録しない。
    this.leaving = true;
    try {
      await this.serial(() => this.remove(owner, api));
      await this.device.dismiss().catch(() => undefined);
      this.setOwner(null);
    } finally { this.leaving = false; }
  }
}
