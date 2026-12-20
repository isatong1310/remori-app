export type ChatEvent =
  | { t: 'prep'; completed: number; total: number; current: number | null }
  | { t: 'text'; v: string }
  | { t: 'insight'; id: string; label: string; sentence: string; inner?: string }
  | { t: 'finished' | 'done' }
  | { t: 'closing'; v: string }
  | { t: 'step'; phase: string }
  | { t: 'offer'; question: string; sides: [string, string] }
  | { t: 'error'; v: string };

function eventOf(line: string, talk = false, prep = false): ChatEvent {
  const event: unknown = JSON.parse(line);
  if (!event || typeof event !== 'object' || !('t' in event)) throw new TypeError('Invalid chat event');
  const e = event as Record<string, unknown>;
  if (prep && e.t === 'prep' && Number.isInteger(e.total) && Number.isInteger(e.completed) && (e.total as number) >= 0 && (e.total as number) <= 20 && (e.completed as number) >= 0 && (e.completed as number) <= (e.total as number) && (e.current === null || (Number.isInteger(e.current) && (e.current as number) >= 1 && (e.current as number) <= (e.total as number)))) return e as ChatEvent;
  if ((e.t === 'text' || e.t === 'error') && typeof e.v === 'string') return e as ChatEvent;
  if (e.t === 'done' || e.t === 'finished') return e as ChatEvent;
  if (talk && e.t === 'closing' && typeof e.v === 'string') return e as ChatEvent;
  if (talk && e.t === 'step' && typeof e.phase === 'string' && ['invite', 'metaphor', 'bridge', 'both', 'choice', 'done', 'declined'].includes(e.phase)) return e as ChatEvent;
  if (talk && e.t === 'offer' && typeof e.question === 'string' && Array.isArray(e.sides) && e.sides.length === 2 && e.sides.every(s => typeof s === 'string')) return e as ChatEvent;
  if (e.t === 'insight' && ['id', 'label', 'sentence'].every((key) => typeof e[key] === 'string') && (e.inner === undefined || typeof e.inner === 'string')) return e as ChatEvent;
  throw new TypeError('Invalid chat event');
}

// 行・UTF-8文字が通信の区切りをまたいでも、一つのイベントとして渡す。
export async function readChatStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: ChatEvent) => void,
  check: () => Promise<void> = async () => {},
  options: { onLine?: () => void; signal?: AbortSignal; protocol?: 'talk' | 'prep' } = {},
) {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let buffer = '', completed = false;
  function line(text: string) {
    // 空の行も、サーバーがまだ返事を続けているしるしとして知らせる。
    options.onLine?.();
    if (!text.trim() || completed) return;
    const event = eventOf(text, options.protocol === 'talk', options.protocol === 'prep');
    onEvent(event);
    if (event.t === 'done') completed = true;
  }
  const abort = () => { void reader.cancel().catch(() => {}); };
  options.signal?.addEventListener('abort', abort, { once: true });
  try {
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    while (!completed) {
      const chunk = await reader.read();
      await check();
      if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      if (chunk.done) { buffer += decoder.decode(); line(buffer); break; }
      buffer += decoder.decode(chunk.value, { stream: true });
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0 && !completed) {
        line(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
      }
      if (buffer.length > 65536) throw new TypeError('Chat line too long');
    }
    if (!completed) throw new TypeError('Chat stream interrupted');
  } finally {
    options.signal?.removeEventListener('abort', abort);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
