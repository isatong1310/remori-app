import { ApiError, type CallApi } from './api';
import { CHAT_DISCONNECTED, CHAT_FAILED, REACTION_LABELS, WRAP_LABEL, canWrap, chatContent, waitingForReaction, type ChatItem, type ChatRequest, type Reaction } from './chat';
import { readPage } from './page';
import type { ChatEvent } from './ndjson';

export type ChatState = {
  items: ChatItem[]; input: string; selectedPhoto: number | null; draft: string; busy: boolean;
  preparing: boolean; slow: boolean; error: string | null; finished: boolean; needsReload: boolean;
  prepProgress?: { completed: number; total: number; current: number | null };
};
type Timer = ReturnType<typeof setTimeout>;
// 写真の中身や会話は持たず、同じ本人が本棚から戻るまで枚数だけを控える。
const preparations = new Map<string, NonNullable<ChatState['prepProgress']>>();
type Clock = { set: (action: () => void, ms: number) => Timer; clear: (timer: Timer) => void };
export type ChatDraft = { input: string; selectedPhoto?: number | null; pending?: { text: string; input: string; selectedPhoto?: number | null; beforeLength: number } };
const PREP_FAILED = '写真を、うまく見られなかったみたい。ページを開き直してね。';
function retryablePrepError(error: unknown) {
  return error instanceof ApiError ? [0, 502, 504].includes(error.status)
    : error instanceof TypeError || (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name));
}

// 画面とテストで同じ送信処理を使う。受理前の失敗だけを取り消し、受理後は保存済みの会話を確かめる。
export class ChatSession {
  private state: ChatState;
  private listeners = new Set<() => void>();
  private controller: AbortController | null = null;
  private slowTimer?: Timer;
  private finishTimer?: Timer;
  private live = true;
  private uncertain: { request: ChatRequest; beforeLength: number } | null = null;
  constructor(private config: { api: CallApi; pageId: string; userId?: string; mediaCount: number; initial: ChatItem[]; finished: () => Promise<void>; onReplyStarted?: () => void; clock?: Clock; draft?: ChatDraft }) {
    this.clock = config.clock ?? { set: (action, ms) => setTimeout(action, ms), clear: timer => clearTimeout(timer) };
    const pending = config.draft?.pending;
    const recorded = pending && config.initial.slice(pending.beforeLength).some(item => item.kind === 'me' && item.text === pending.text);
    const input = recorded && config.draft?.input === pending.input ? '' : config.draft?.input || (pending && !recorded ? pending.input : '');
    const draftPhoto = recorded ? null : config.draft?.selectedPhoto ?? pending?.selectedPhoto ?? null;
    const selectedPhoto = draftPhoto !== null && Number.isInteger(draftPhoto) && draftPhoto > 0 && draftPhoto <= config.mediaCount ? draftPhoto : null;
    if (config.draft) { config.draft.input = input; config.draft.selectedPhoto = selectedPhoto; if (recorded) config.draft.pending = undefined; }
    this.state = { items: config.initial, input, selectedPhoto, draft: '', busy: false, preparing: !config.initial.length, slow: false, error: null, finished: false, needsReload: false, prepProgress: config.userId && !config.initial.length ? preparations.get(`${config.userId}:${config.pageId}`) : undefined };
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private clock: Clock;
  private patch(next: Partial<ChatState>) {
    if (!this.live) return;
    this.state = { ...this.state, ...next };
    if (this.config.userId && next.prepProgress) {
      preparations.set(`${this.config.userId}:${this.config.pageId}`, next.prepProgress);
      if (preparations.size > 100) preparations.delete(preparations.keys().next().value!);
    }
    if (this.config.draft) { this.config.draft.input = this.state.input; this.config.draft.selectedPhoto = this.state.selectedPhoto; }
    this.listeners.forEach((listener) => listener());
  }
  setOnFinished(finished: () => Promise<void>) { this.config.finished = finished; }
  activate() { this.live = true; this.patch({ busy: false, preparing: !this.state.items.length && !this.state.error }); }
  dispose() {
    this.live = false;
    this.controller?.abort(); this.controller = null;
    if (this.slowTimer) this.clock.clear(this.slowTimer);
    if (this.finishTimer) this.clock.clear(this.finishTimer);
  }
  setInput = (input: string) => {
    // 再開後に本人が消した／書き直した文章を、古い送信の控えから復活させない。
    if (this.live && !this.controller && this.config.draft?.pending && input !== this.config.draft.pending.input) this.config.draft.pending = undefined;
    this.patch({ input: input.slice(0, 1000) });
  };
  // 場面は選ぶだけでは送らない。本人が言葉を添えたり選び直してから、同じ発言として送る。
  selectPhoto = (index: number | null) => {
    if (!this.live || this.controller || this.state.preparing || this.state.finished || this.state.needsReload || waitingForReaction(this.state.items)) return;
    if (index !== null && (!Number.isInteger(index) || index < 1 || index > this.config.mediaCount)) return;
    if (this.config.draft?.pending) this.config.draft.pending = undefined;
    this.patch({ selectedPhoto: index, error: null });
  };
  async start() {
    if (!this.live || this.controller || this.state.items.length || this.state.finished || this.state.needsReload) return;
    const controller = new AbortController(); this.controller = controller;
    this.patch({ preparing: true, error: null });
    try {
      await this.preparePhotos(controller);
      if (this.current(controller)) { this.patch({ preparing: false }); await this.exchange({ kind: 'start' }, controller); }
    } catch (error) {
      if (this.current(controller)) this.patch({ preparing: false, error: error instanceof ApiError && error.status && error.status !== 503 && !retryablePrepError(error) ? error.message : PREP_FAILED });
    } finally { if (this.controller === controller) this.controller = null; }
  }
  private async preparePhotos(controller: AbortController) {
    const preparation = new AbortController();
    let timer: Timer | undefined;
    let cancel = () => {};
    // 通信中・再送待ち・認証の待機も含めて3分。会話を始める前に、この期限は片付ける。
    const stopped = new Promise<never>((_resolve, reject) => {
      cancel = () => { reject(new DOMException('Aborted', 'AbortError')); preparation.abort(); };
      timer = this.clock.set(() => { reject(new Error(PREP_FAILED)); preparation.abort(); }, 180_000);
      controller.signal.addEventListener('abort', cancel, { once: true });
      if (controller.signal.aborted) cancel();
    });
    const prepare = async () => {
      let retriedFailure = false;
      while (!preparation.signal.aborted) {
        try {
          await this.config.api(`/api/p/${this.config.pageId}/prep`, { method: 'POST', body: {}, signal: preparation.signal, timeoutMs: 130_000, stream: {
            protocol: 'prep', accepted: () => {},
            event: event => {
              if (!this.current(controller) || preparation.signal.aborted) return;
              if (event.t === 'prep') this.patch({ prepProgress: { completed: event.completed, total: event.total, current: event.current } });
              if (event.t === 'error') throw new ApiError(event.v, 422);
            },
          } });
          return;
        } catch (error) {
          if (!this.current(controller) || preparation.signal.aborted) throw error;
          const stillPreparing = error instanceof ApiError && error.status === 503;
          // 503の待機と、通信・502・504を一度だけやり直す枠は別に数える。
          if (!stillPreparing) {
            if (retriedFailure || !retryablePrepError(error)) throw error;
            retriedFailure = true;
          }
          await this.waitForPrepRetry(preparation, stillPreparing ? 5000 : 3000);
        }
      }
      throw new DOMException('Aborted', 'AbortError');
    };
    try { await Promise.race([prepare(), stopped]); }
    finally {
      if (timer !== undefined) this.clock.clear(timer);
      controller.signal.removeEventListener('abort', cancel);
      preparation.abort();
    }
  }
  private waitForPrepRetry(controller: AbortController, delayMs: number) {
    return new Promise<void>(resolve => {
      const finish = () => {
        this.clock.clear(timer);
        controller.signal.removeEventListener('abort', finish);
        resolve();
      };
      const timer = this.clock.set(finish, delayMs);
      controller.signal.addEventListener('abort', finish, { once: true });
      if (controller.signal.aborted) finish();
    });
  }
  private current(controller: AbortController) { return this.live && this.controller === controller && !controller.signal.aborted; }
  async send() {
    if (this.controller || this.state.busy || this.state.preparing || waitingForReaction(this.state.items) || this.state.finished || this.state.needsReload) return;
    if (!this.state.items.length) return this.start();
    const words = this.state.input.trim();
    const text = this.state.selectedPhoto ? `[[photo:${this.state.selectedPhoto}]]${words ? ` ${words}` : ''}` : words;
    if (!text) return;
    if (text.length > 1000) { this.patch({ error: '場面を添えるときは、言葉を少し短くしてね。' }); return; }
    return this.run({ kind: 'message', text });
  }
  // 会話を短く終える（10/23 社長「その人によっちゃその会話すらもめんどくさくなってしまう人もいる」）
  async wrap() {
    if (this.controller || this.state.busy || this.state.preparing || waitingForReaction(this.state.items) || this.state.finished || this.state.needsReload || !canWrap(this.state.items)) return;
    return this.run({ kind: 'wrap' });
  }
  async pick(index: number) {
    if (this.state.needsReload) return;
    const last = this.state.items.at(-1);
    if (!Number.isInteger(index) || index < 1 || index > this.config.mediaCount || this.controller || this.state.preparing || this.state.finished || waitingForReaction(this.state.items) || last?.kind !== 'memoreat' || !chatContent(last.text, this.config.mediaCount).pick) return;
    const words = this.state.input.trim();
    const text = `[[photo:${index}]]${words ? ` ${words}` : ''}`;
    if (text.length > 1000) return;
    return this.run({ kind: 'message', text });
  }
  async react(insightId: string, reaction: Reaction, words: string) {
    if (this.state.needsReload) return;
    if (this.controller || this.state.preparing || this.state.finished || words.trim().length > 300 || !this.state.items.some((item) => item.kind === 'insight' && item.id === insightId && item.reaction === null)) return;
    return this.run({ kind: 'reaction', insightId, reaction, words: words.trim() || undefined });
  }
  private async run(request: ChatRequest) {
    if (!this.live || this.controller) return;
    const controller = new AbortController(); this.controller = controller;
    try { await this.exchange(request, controller); }
    finally { if (this.controller === controller) this.controller = null; }
  }
  private async exchange(request: ChatRequest, controller: AbortController) {
    const before = this.state.items, originalInput = this.state.input, originalPhoto = this.state.selectedPhoto;
    if (request.kind === 'message' && this.config.draft) this.config.draft.pending = { text: request.text, input: originalInput, selectedPhoto: originalPhoto, beforeLength: before.length };
    let text = '', accepted = false;
    const active = () => this.current(controller);
    this.patch({ busy: true, slow: false, error: null });
    if (request.kind === 'message') this.patch({ input: '', selectedPhoto: null, items: [...before, { kind: 'me', text: request.text }] });
    if (request.kind === 'wrap') this.patch({ items: [...before, { kind: 'me', text: WRAP_LABEL }] });
    this.slowTimer = this.clock.set(() => { if (active()) this.patch({ slow: true }); }, 15000);
    const commit = () => { if (!active()) return; this.patch({ items: text.trim() ? [...this.state.items, { kind: 'memoreat', text }] : this.state.items, draft: '' }); text = ''; };
    let replied = false;
    const replyStarted = () => { if (!replied) { replied = true; this.config.onReplyStarted?.(); } };
    const event = (value: ChatEvent) => {
      if (!active()) return;
      if (value.t === 'text') { if (value.v.trim()) replyStarted(); text += value.v; this.patch({ draft: text }); }
      if (value.t === 'insight') { replyStarted(); commit(); this.patch({ items: [...this.state.items, { kind: 'insight', id: value.id, label: value.label, sentence: value.sentence, inner: value.inner, reaction: null }] }); }
      if (value.t === 'finished') this.patch({ finished: true });
      if (value.t === 'error') {
        this.uncertain = { request, beforeLength: before.length };
        this.patch({ error: value.v, needsReload: true });
      }
    };
    try {
      await this.config.api<void>(`/api/p/${this.config.pageId}/chat`, {
        method: 'POST', body: { ...request, wordReview: 1 }, signal: controller.signal, timeoutMs: 300_000,
        stream: {
          idleTimeoutMs: 45_000,
          accepted: () => {
            if (!active()) return;
            accepted = true;
            if (request.kind === 'reaction') this.patch({ items: this.state.items.map((item) => item.kind === 'insight' && item.id === request.insightId ? { ...item, reaction: request.reaction } : item).concat([{ kind: 'me', text: `${REACTION_LABELS[request.reaction]}${request.words ? `\n${request.words}` : ''}` }]) });
          },
          event,
        },
      });
      commit();
      if (active() && !this.state.needsReload && this.config.draft) this.config.draft.pending = undefined;
    } catch (error) {
      if (!active()) return;
      commit();
      if (!accepted && request.kind === 'message') this.patch({ items: before, input: this.state.input || originalInput, selectedPhoto: originalPhoto });
      if (!accepted && request.kind === 'wrap') this.patch({ items: before });
      // HTTPの応答前に切れても、サーバーでは記録済みかもしれない。
      const needsReload = accepted || (error instanceof ApiError && error.code === 'INSIGHT_CHANGED')
        || !(error instanceof ApiError && error.status >= 400 && error.status < 500);
      if (needsReload) this.uncertain = { request, beforeLength: before.length };
      this.patch({ needsReload, error: error instanceof TypeError ? CHAT_DISCONNECTED : error instanceof Error ? error.message : CHAT_FAILED });
    } finally {
      if (active()) {
        if (this.slowTimer) this.clock.clear(this.slowTimer);
        this.patch({ busy: false });
        if (this.state.finished) this.finishTimer = this.clock.set(() => { if (this.live) void this.config.finished().catch((error) => this.patch({ error: error instanceof Error ? error.message : CHAT_FAILED })); }, 1800);
      }
    }
  }
  async reload() {
    if (!this.live || this.controller) return;
    const controller = new AbortController(); this.controller = controller;
    this.patch({ busy: true, error: null });
    try {
      const view = await readPage(this.config.api, this.config.pageId, controller.signal);
      if (!this.current(controller)) return;
      if (view.state !== 'owner' || view.memory?.status !== 'cooking') { await this.config.finished(); return; }
      const pending = this.uncertain;
      const pendingText = pending?.request.kind === 'message' ? pending.request.text : null;
      const recorded = pending && pendingText !== null && view.chat.slice(pending.beforeLength).some(item => item.kind === 'me' && item.text === pendingText);
      if (recorded && this.config.draft) this.config.draft.pending = undefined;
      this.uncertain = null;
      this.patch({ items: view.chat, draft: '', preparing: false, needsReload: false, ...(recorded ? { input: '', selectedPhoto: null } : {}) });
    } catch (error) { if (this.current(controller)) this.patch({ error: error instanceof Error ? error.message : CHAT_FAILED }); }
    finally { if (this.current(controller)) this.patch({ busy: false }); if (this.controller === controller) this.controller = null; }
  }
}
