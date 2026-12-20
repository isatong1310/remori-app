import { ApiError, type CallApi } from './api';
import { CHAT_DISCONNECTED, CHAT_FAILED } from './chat';
import { parseTalk, parseTalkDuplicate, parseTalkEnd, parseTalkStatus, talkPhase, validOwnQuestion, type TalkItem, type TalkPhase, type TalkSnapshot } from './talk';

export type TalkState = {
  talkId: string | null; phase: TalkPhase | null; items: TalkItem[];
  input: string; ownQuestion: string; rewriting: boolean; draft: string;
  busy: boolean; loading: boolean; slow: boolean; error: string | null; needsReload: boolean;
};
type Action = { kind: 'accept' | 'decline' } | { kind: 'message'; text: string } | { kind: 'carry'; choice: 'keep' | 'rewrite' | 'skip'; text?: string };
export type TalkDraft = { talkId?: string | null; input: string; ownQuestion: string; rewriting: boolean; pending?: { talkId: string; clientId: string; text: string; beforeLength: number } | null };

// 保存された会話が正。書き込みの成否が不明なら、再送する前にGETで確かめる。
export class TalkSession {
  private state: TalkState = { talkId: null, phase: null, items: [], input: '', ownQuestion: '', rewriting: false, draft: '', busy: false, loading: true, slow: false, error: null, needsReload: false };
  private listeners = new Set<() => void>();
  private controller: AbortController | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private live = true;
  private get pending() { return this.draft.pending ?? null; }
  private set pending(value: TalkDraft['pending']) { this.draft.pending = value; }
  private draft: TalkDraft;
  constructor(private config: { api: CallApi; createClientId: () => string; readProof: () => string | undefined; home: () => void; blocked: () => void; onReply?: () => void; draft?: TalkDraft }) {
    this.draft = config.draft ?? { input: '', ownQuestion: '', rewriting: false };
    this.state = { ...this.state, input: this.draft.input, ownQuestion: this.draft.ownQuestion, rewriting: this.draft.rewriting };
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private patch(next: Partial<TalkState>) { if (this.live) {
    this.state = { ...this.state, ...next };
    Object.assign(this.draft, { input: this.state.input, ownQuestion: this.state.ownQuestion, rewriting: this.state.rewriting });
    this.listeners.forEach(listener => listener());
  } }
  activate() { this.live = true; }
  dispose() { this.live = false; this.controller?.abort(); this.controller = null; clearTimeout(this.timer); }
  private current(controller: AbortController) { return this.live && this.controller === controller && !controller.signal.aborted; }
  private proof() {
    const proof = this.config.readProof();
    if (!proof) throw new ApiError('REMORIの底に、もう一度タッチしてね。', 403, 'NOT_OPENED');
    return proof;
  }
  private fail(error: unknown) {
    if (error instanceof ApiError && error.status === 403) { this.patch({ items: [], draft: '' }); this.config.blocked(); return; }
    if (error instanceof ApiError && error.status === 409 && error.code === 'NOT_YET') { this.config.home(); return; }
    this.patch({ error: error instanceof TypeError ? CHAT_DISCONNECTED : error instanceof Error ? error.message : CHAT_FAILED, needsReload: true });
  }
  private apply(talk: TalkSnapshot) {
    if (this.draft.talkId && this.draft.talkId !== talk.talkId) this.patch({ input: '', ownQuestion: '', rewriting: false });
    this.draft.talkId = talk.talkId;
    const pending = this.pending?.talkId === talk.talkId ? this.pending : null;
    const recorded = pending && talk.items.slice(pending.beforeLength).some(item => item.kind === 'me' && item.text === pending.text);
    this.patch({ ...talk, loading: false, draft: '', needsReload: false, error: null,
      ...(pending ? { input: recorded ? '' : pending.text } : {}) });
    // GETが保存完了より先に返っても、同じ発言の送信IDを捨てない。
    this.pending = recorded ? null : pending;
  }
  open = () => this.load(true);
  reload = () => this.load(!this.state.talkId);
  private async load(start: boolean) {
    if (!this.live || this.controller) return;
    const controller = new AbortController(); this.controller = controller;
    this.patch({ busy: true, loading: !this.state.items.length, error: null });
    try {
      const result = parseTalkStatus(await this.config.api<unknown>('/api/talk', { proof: this.proof(), signal: controller.signal }));
      if (!this.current(controller)) return;
      if (result.state === 'active') this.apply(result.talk);
      else if (result.state === 'ready' && start && !this.state.talkId) {
        const talk = parseTalk(await this.config.api<unknown>('/api/talk', { method: 'POST', body: { kind: 'start' }, proof: this.proof(), signal: controller.signal }));
        if (this.current(controller)) this.apply(talk);
      } else this.config.home();
    } catch (error) { if (this.current(controller)) this.fail(error); }
    finally { if (this.current(controller)) this.patch({ busy: false, loading: false }); if (this.controller === controller) this.controller = null; }
  }
  setInput = (input: string) => {
    // 再開後に消した／書き直した文章を、送信待ちの控えで上書きしない。
    if (this.live && !this.controller && this.pending && input.trim() !== this.pending.text) this.pending = null;
    this.patch({ input: input.slice(0, 1000) });
  };
  setOwnQuestion = (ownQuestion: string) => this.patch({ ownQuestion });
  rewrite = () => { if (!this.state.busy && !this.state.needsReload && this.state.phase === 'choice') this.patch({ rewriting: true }); };
  accept = () => this.state.phase === 'invite' ? this.run({ kind: 'accept' }) : Promise.resolve();
  decline = () => this.state.phase === 'invite' ? this.run({ kind: 'decline' }) : Promise.resolve();
  send = () => {
    const text = this.state.input.trim();
    if (!text || text.length > 1000 || !this.canMessage()) return Promise.resolve();
    return this.run({ kind: 'message', text });
  };
  carry = (choice: 'keep' | 'rewrite' | 'skip') => {
    if (this.state.phase !== 'choice' || !this.state.items.some(i => i.kind === 'offer')) return Promise.resolve();
    const text = this.state.ownQuestion.trim();
    if (choice === 'rewrite' && !validOwnQuestion(text)) return Promise.resolve();
    return this.run({ kind: 'carry', choice, ...(choice === 'rewrite' ? { text } : {}) });
  };
  private canMessage() { return ['metaphor', 'bridge', 'both', 'choice'].includes(this.state.phase ?? '') && !this.state.items.some(i => i.kind === 'offer'); }
  private async run(action: Action) {
    if (!this.live || this.controller || this.state.busy || this.state.needsReload || !this.state.talkId) return;
    const controller = new AbortController(); this.controller = controller;
    const before = this.state.items;
    let text = '', replied = false;
    const active = () => this.current(controller);
    const commit = () => {
      if (!active()) return;
      if (text.trim()) this.patch({ items: [...this.state.items, { kind: 'remori', text }] });
      text = ''; this.patch({ draft: '' });
    };
    const reply = () => { if (!replied) { replied = true; this.config.onReply?.(); } };
    this.patch({ busy: true, slow: false, error: null });
    this.timer = setTimeout(() => { if (active()) this.patch({ slow: true }); }, 15000);
    try {
      const proof = this.proof();
      if (action.kind === 'message') {
        if (this.pending?.talkId !== this.state.talkId || this.pending.text !== action.text) {
          this.pending = { talkId: this.state.talkId, clientId: this.config.createClientId(), text: action.text, beforeLength: before.length };
        }
        this.patch({ input: '', items: [...before, { kind: 'me', text: action.text }] });
      } else if (action.kind === 'accept') this.patch({ items: [...before, { kind: 'me', text: 'いいよ' }] });
      const streaming = action.kind === 'message' || action.kind === 'accept';
      const result = await this.config.api<unknown>('/api/talk', {
        method: 'POST', proof, body: { ...action, talkId: this.state.talkId, ...(action.kind === 'message' ? { clientId: this.pending!.clientId } : {}) }, signal: controller.signal,
        timeoutMs: streaming ? 300_000 : 20_000,
        ...(streaming ? { stream: { protocol: 'talk' as const, accepted: () => {}, idleTimeoutMs: 45_000, event: (event: import('./ndjson').ChatEvent) => {
          if (!active()) return;
          if (event.t === 'text') { if (event.v.trim()) reply(); text += event.v; this.patch({ draft: text }); }
          if (event.t === 'offer') { reply(); commit(); this.patch({ phase: 'choice', items: [...this.state.items, { kind: 'offer', question: event.question, sides: event.sides }] }); }
          if (event.t === 'closing') { reply(); commit(); this.patch({ phase: 'done', items: [...this.state.items, { kind: 'remori', text: event.v }] }); }
          if (event.t === 'step') this.patch({ phase: talkPhase(event.phase) });
          if (event.t === 'error') this.patch({ error: event.v, needsReload: true });
          // doneのあとにストリームの検証・片付けが終わってから入力を戻す。
        } } } : {}),
      });
      if (!active()) return;
      const duplicate = action.kind === 'message' ? parseTalkDuplicate(result, this.state.talkId) : null;
      if (duplicate) {
        this.pending = null;
        this.apply(duplicate);
        this.patch({ input: '', rewriting: false });
        reply();
        return;
      }
      commit();
      if (!streaming || result !== undefined) {
        const end = parseTalkEnd(result); reply();
        this.patch({ phase: end.phase, items: [...this.state.items, { kind: 'remori', text: end.text }], rewriting: false });
      }
      if (!this.state.needsReload) this.pending = null;
    } catch (error) {
      if (!active()) return;
      commit();
      // HTTPで断られた発言は表示から戻す。受理が不明な通信切断はGETまで保留。
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) this.patch({ items: before, ...(action.kind === 'message' ? { input: action.text } : {}) });
      this.fail(error);
    } finally {
      if (active()) { clearTimeout(this.timer); this.patch({ busy: false }); }
      if (this.controller === controller) this.controller = null;
    }
  }
}
