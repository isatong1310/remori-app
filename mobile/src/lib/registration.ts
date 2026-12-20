import { ApiError, type CallApi } from './api';
import type { OpenGrant } from './open-grant';
import type { TagTarget } from './tag-url';

// この関数は確認ボタンを押したあとだけ呼ぶ。スキャンだけでは所有権を書き換えない。
export async function registerTarget(api: CallApi, target: TagTarget, signal?: AbortSignal) {
  const prefix = target.kind === 'page' ? `/api/p/${target.id}` : `/api/r/${target.id}`;
  const result = await api<{ ok?: unknown }>(`${prefix}/link`, { method: 'POST', body: target.kind === 'page' ? { code: null } : {}, signal });
  if (result.ok !== true) throw new ApiError('登録を確かめられなかったよ。もう一度、試してみよう。', 502);
  return target.kind === 'remori' ? api<OpenGrant>(`${prefix}/open`, { method: 'POST', body: {}, signal }) : null;
}

export function registrationFailure(error: unknown): 'other-owner' | 'missing' | 'error' {
  if (!(error instanceof ApiError)) return 'error';
  if (error.code === 'OTHER_OWNER') return 'other-owner';
  if (error.code === 'MISSING' || error.status === 404) return 'missing';
  if (error.code) return 'error';
  // errorCode の無い古いサーバー：409には買い足しページもある。statusだけで「ほかの人」と言わない。
  if ([403, 409].includes(error.status) && /別のアカウントにつながっているよ/.test(error.message)) return 'other-owner';
  return 'error';
}

export async function loadBookCount(api: CallApi, proof: string, signal?: AbortSignal): Promise<number | null> {
  try {
    // docs/app.mdで予定されている読み取りAPI。未提供なら数を推測しない。
    const data = await api<unknown>('/api/home', { proof, signal });
    if (data && typeof data === 'object' && 'bookCount' in data && Number.isSafeInteger(data.bookCount) && (data.bookCount as number) >= 0) return data.bookCount as number;
    throw new ApiError('本の数を、いまは確かめられないよ。', 502);
  } catch (error) {
    if (error instanceof ApiError && [404, 405, 501].includes(error.status)) return null;
    throw error;
  }
}
