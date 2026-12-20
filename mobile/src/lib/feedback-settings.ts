export type FeedbackName = 'tap' | 'select' | 'send' | 'reply' | 'page' | 'scan' | 'bind' | 'error' | 'touch' | 'listen' | 'insight' | 'lift' | 'place' | 'uploaded' | 'videoReady';
export type FeedbackPreference = { sound: boolean; haptics: boolean };
export type Haptic = 'light' | 'soft' | 'selection' | 'success' | 'warning';
export const feedbackHaptic = (name: FeedbackName): Haptic | null =>
  ['scan', 'bind', 'uploaded', 'videoReady'].includes(name) ? 'success' : name === 'error' ? 'warning' : name === 'select' ? 'selection'
    : ['page', 'touch', 'listen', 'insight', 'lift', 'place'].includes(name) ? 'soft' : name === 'reply' ? null : 'light';

export class FeedbackSettings {
  private value: FeedbackPreference = { sound: true, haptics: true };
  ready = false;
  private revision = 0;
  private writes = Promise.resolve();
  private listeners = new Set<() => void>();
  constructor(private storage: { get(): Promise<string | null>; set(value: string): Promise<void> }, private stop: () => void) {}
  getSnapshot = () => this.value;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  async load() {
    const revision = this.revision;
    try {
      const raw = await this.storage.get();
      // 旧版でオフにした人には、両方オフを引き継ぐ。
      const saved = raw === 'off' ? { sound: false, haptics: false } : raw === 'on' || !raw ? { sound: true, haptics: true } : JSON.parse(raw);
      if (revision === this.revision && typeof saved?.sound === 'boolean' && typeof saved?.haptics === 'boolean') this.value = { sound: saved.sound, haptics: saved.haptics };
    } catch { /* 保存できない端末では、この起動中だけの設定を使う。 */ }
    this.ready = true; this.listeners.forEach(listener => listener());
  }
  set = (kind: keyof FeedbackPreference, enabled: boolean) => {
    this.revision++; this.value = { ...this.value, [kind]: enabled };
    if (!enabled) this.stop();
    this.listeners.forEach(listener => listener());
    // 素早く切り替えても、古い書き込みが最後に残らない。
    const saved = JSON.stringify(this.value);
    this.writes = this.writes.then(() => this.storage.set(saved)).catch(() => undefined);
    return this.writes;
  };
}
