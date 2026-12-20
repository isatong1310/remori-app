import { feedbackHaptic, type FeedbackName, type FeedbackSettings, type Haptic } from './feedback-settings';

export const soundDurations = { page: 640, scan: 680, bind: 1000, touch: 240, insight: 720, send: 440, reply: 240, select: 140, lift: 400, place: 580, uploaded: 620, videoReady: 1000 } as const;
export type SoundName = keyof typeof soundDurations;
type Output = { stop(): void; play(name: SoundName, current: () => boolean): Promise<void>; haptic(kind: Haptic): Promise<void> };

// 音源やOSに依存しない制御。抑制中の出来事は後から鳴らさず、その場で捨てる。
export class FeedbackEngine {
  private active = false;
  private screenReader = true;
  private reduced = true;
  private generation = 0;
  private blocks = new Set<symbol>();
  private lastHaptic = -Infinity;
  private lastEvents = new Map<FeedbackName, number>();
  private soundUntil = -Infinity;
  private priority = 0;
  constructor(private settings: FeedbackSettings, private output: Output, private now = Date.now) {}
  stop = () => { this.generation++; this.soundUntil = -Infinity; this.output.stop(); };
  setActive(value: boolean) { this.active = value; if (!value) this.stop(); }
  setAccessibility(reader: boolean, reduced: boolean) { this.screenReader = reader; this.reduced = reduced; if (reader || reduced) this.stop(); }
  suspend() {
    const key = Symbol('media'); this.blocks.add(key); this.stop();
    return () => { this.blocks.delete(key); };
  }
  emit(name: FeedbackName) {
    if (!this.active || !this.settings.ready || this.blocks.size) return;
    const now = this.now(), cooldown = name === 'error' || name === 'scan' ? 600 : name === 'bind' ? 1000 : name === 'touch' ? 450 : 100;
    if (now - (this.lastEvents.get(name) ?? -Infinity) < cooldown) return;
    this.lastEvents.set(name, now);
    const settings = this.settings.getSnapshot();
    const haptic = feedbackHaptic(name);
    if (settings.haptics && haptic && now - this.lastHaptic >= 100) {
      this.lastHaptic = now;
      const brief = this.screenReader || this.reduced;
      void this.output.haptic(brief && (haptic === 'success' || haptic === 'warning') ? 'soft' : haptic).catch(() => undefined);
    }
    if (!settings.sound || this.screenReader || this.reduced || !(name in soundDurations)) return;
    const sound = name as SoundName, priority = name === 'uploaded' || name === 'videoReady' ? 3 : name === 'bind' ? 2 : name === 'scan' || name === 'reply' || name === 'place' ? 1 : 0;
    if (now < this.soundUntil && priority <= this.priority) return;
    this.stop(); this.priority = priority; this.soundUntil = now + soundDurations[sound] + 60;
    const token = this.generation;
    const current = () => token === this.generation && this.now() - now < 180 && this.active && !this.blocks.size && this.settings.getSnapshot().sound && !this.screenReader && !this.reduced;
    void this.output.play(sound, current).catch(() => undefined);
  }
}
