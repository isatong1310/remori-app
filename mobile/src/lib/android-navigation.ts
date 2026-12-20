import type { TagTarget } from './tag-url';

// Androidの外部タッチが、いま開いている本や送信中の画面を作り直さないための一時的なしるし。
// 画面のフォーカスを失うと解除する。ログイン情報や旅の内容は保存しない。
export class AndroidNavigationGuard {
  private targets = new Map<symbol, TagTarget>();
  private blocks = new Set<symbol>();
  private auth = new Set<symbol>();

  hold(target?: TagTarget, blocked = false) {
    const token = Symbol('android-screen');
    if (target) this.targets.set(token, target);
    if (blocked) this.blocks.add(token);
    return () => { this.targets.delete(token); this.blocks.delete(token); };
  }

  beginAuth() {
    const token = Symbol('android-auth');
    this.auth.add(token);
    return () => { this.auth.delete(token); };
  }

  get authenticating() { return this.auth.size > 0; }

  ignores(target: TagTarget) {
    return this.blocks.size > 0 || this.authenticating ||
      [...this.targets.values()].some(value => value.kind === target.kind && value.id === target.id);
  }
}

export const androidNavigation = new AndroidNavigationGuard();
