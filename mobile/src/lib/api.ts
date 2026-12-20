import { readChatStream, type ChatEvent } from './ndjson';
export class ApiError extends Error {
  // code：サーバーが付ける種類（errorCode。OTHER_OWNER など）。古いサーバーや通信の失敗では無い。
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}
export type ApiSession = { access_token: string; expires_at?: number; user: { id: string }; twoStep?: string | null };
export interface ApiAuth {
  getSession(): Promise<ApiSession | null>;
  refreshSession(): Promise<ApiSession | null>;
  unauthorized(error?: ApiError): Promise<void>;
}
const retryMessage = 'うまくいかなかったみたい。もう一度、試してみよう。';
export const networkMessage = 'つながりが、少し途切れたみたい。電波のあるところで、もう一度試してみよう。';

export function createApi({ auth, base = 'https://remori.jp', fetcher = fetch, streamFetcher = fetcher, now = Date.now }: { auth: ApiAuth; base?: string; fetcher?: typeof fetch; streamFetcher?: typeof fetch; now?: () => number }) {
  const origin = new URL(base);
  if ((origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))) || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) throw new Error('Invalid API base');
  let refreshing: Promise<ApiSession | null> | null = null;
  async function unauthorized(error = new ApiError('先にログインしてね', 401, 'SIGNED_OUT')): Promise<never> {
    await auth.unauthorized(error);
    throw error;
  }
  return async function callApi<T>(path: string, options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; query?: Record<string, string>; proof?: string; signal?: AbortSignal; stream?: { accepted: () => void; event: (event: ChatEvent) => void; idleTimeoutMs?: number; protocol?: 'talk' | 'prep' }; timeoutMs?: number } = {}): Promise<T> {
    if (!/^\/api\/[a-zA-Z0-9/_-]+$/.test(path) || path.includes('//')) throw new Error('Invalid API path');
    let session = await auth.getSession();
    if (!session) return unauthorized();
    const userId = session.user.id;
    if (!session.expires_at || session.expires_at * 1000 <= now() + 60_000) {
      // 同時リクエストでrefresh tokenを何度も交換しない。
      refreshing ??= auth.refreshSession().finally(() => { refreshing = null; });
      session = await refreshing;
      if (!session) return unauthorized();
      if (session.user.id !== userId) throw new ApiError('先にログインしてね', 401);
    }
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const controller = new AbortController();
    const abort = () => controller.abort();
    options.signal?.addEventListener('abort', abort);
    // 会話だけは全体で300秒まで。ほかのAPIの既定値と上限は変えない。
    const timer = setTimeout(abort, Math.min(options.stream ? 300_000 : 180_000, Math.max(1, options.timeoutMs ?? 20_000)));
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    const receivedLine = () => {
      if (idleTimer !== undefined) clearTimeout(idleTimer);
      if (options.stream?.idleTimeoutMs !== undefined && !controller.signal.aborted) {
        idleTimer = setTimeout(abort, Math.max(1, options.stream.idleTimeoutMs));
      }
    };
    receivedLine();
    try {
      const url = new URL(path, origin);
      for (const [key, value] of Object.entries(options.query ?? {})) url.searchParams.set(key, value);
      const response = await (options.stream ? streamFetcher : fetcher)(url.toString(), {
        method: options.method ?? 'GET', credentials: 'omit', redirect: 'error', signal: controller.signal,
        headers: { Accept: options.stream ? 'application/x-ndjson' : 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}`, ...(session.twoStep ? { 'X-Remori-Auth': session.twoStep } : {}), ...(options.proof ? { 'X-Remori-Open': options.proof } : {}) },
        ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      });
      // 別アカウントへの切替・ログアウト後に、前の結果を渡さない。
      if ((await auth.getSession())?.user.id !== userId) throw new ApiError('先にログインしてね', 401);
      if (response.status === 401) {
        const failure: unknown = await response.json().catch(() => null);
        const message = failure && typeof failure === 'object' && 'error' in failure && typeof failure.error === 'string' ? failure.error : '先にログインしてね';
        const code = failure && typeof failure === 'object' && 'errorCode' in failure && typeof failure.errorCode === 'string' ? failure.errorCode : 'SIGNED_OUT';
        if ((await auth.getSession())?.user.id !== userId) throw new ApiError('先にログインしてね', 401);
        return unauthorized(new ApiError(message, 401, code));
      }
      // たとえ話は、問いなし終了と同じ送信IDの送り直しには通常のJSONを返す。
      const talkJson = (options.stream?.protocol === 'talk' || options.stream?.protocol === 'prep') && response.headers.get('content-type')?.includes('application/json');
      if (response.ok && options.stream && !talkJson) {
        if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
        if (!response.body || !response.headers.get('content-type')?.includes('application/x-ndjson')) throw new TypeError('Invalid chat response');
        options.stream.accepted();
        await readChatStream(response.body, options.stream.event, async () => {
          if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
          if ((await auth.getSession())?.user.id !== userId) throw new ApiError('先にログインしてね', 401);
        }, { onLine: receivedLine, signal: controller.signal, protocol: options.stream.protocol });
        return undefined as T;
      }
      const data: unknown = await response.json().catch(error => {
        // 成功応答の本文が通信中に切れた場合も、status 0の通信エラーとして渡す。
        if (response.ok && error instanceof TypeError) throw error;
        return null;
      });
      // 本文の読み込み中に閉じた画面・別アカウントへ結果を渡さない。
      // 既に受け取った403/409等は、本文の時間切れでも通信エラーに置き換えない。
      if (options.signal?.aborted || (controller.signal.aborted && response.ok)) throw new DOMException('Aborted', 'AbortError');
      if ((await auth.getSession())?.user.id !== userId) throw new ApiError('先にログインしてね', 401);
      if (!response.ok) {
        const text = data && typeof data === 'object' && 'error' in data && typeof data.error === 'string' ? data.error : retryMessage;
        const code = data && typeof data === 'object' && 'errorCode' in data && typeof data.errorCode === 'string' ? data.errorCode : undefined;
        throw new ApiError(text, response.status, code);
      }
      if (!data || typeof data !== 'object') throw new ApiError(retryMessage, response.status);
      return data as T;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (options.signal?.aborted) throw error;
      throw options.stream ? new TypeError('Chat stream interrupted') : new ApiError(networkMessage, 0);
    } finally {
      clearTimeout(timer);
      if (idleTimer !== undefined) clearTimeout(idleTimer);
      options.signal?.removeEventListener('abort', abort);
    }
  };
}
export type CallApi = ReturnType<typeof createApi>;
