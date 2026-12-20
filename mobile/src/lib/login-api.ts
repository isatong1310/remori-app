import { supabase } from './supabase';
import { storeTwoStepProof } from './two-step-proof';
export type LoginStage = 'signedOut' | 'complete' | 'password' | 'setup';
export type LoginReply = { stage?: LoginStage; challenge?: string; requiresTag?: boolean; email?: string; session?: { access_token: string; refresh_token: string }; proof?: string | null };
// 通常APIと異なり、ここだけは2段階確認が終わる前に呼ぶ。
export async function loginApi(path: 'email' | 'verify' | 'password' | 'status', body?: unknown, accessToken?: string): Promise<LoginReply> {
  const base = process.env.EXPO_PUBLIC_API_BASE?.trim() || 'https://remori.jp';
  const url = new URL(base);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Invalid API base');
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(new URL(`/api/auth/${path}`, url), { method: body === undefined ? 'GET' : 'POST', credentials: 'omit', redirect: 'error', signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken ?? 'mobile'}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? 'いまは確かめられなかったよ。');
    return data;
  } catch (error) {
    if (error instanceof TypeError || controller.signal.aborted) throw new Error('つながりを確かめて、もう一度試してね。');
    throw error;
  } finally { clearTimeout(timer); }
}
export async function acceptLogin(reply: LoginReply) {
  if (!reply.session || !supabase) throw new Error('もう一度ログインしてね。');
  await storeTwoStepProof(reply.stage === 'complete' ? reply.proof ?? null : null);
  const { error } = await supabase.auth.setSession(reply.session);
  if (error) { await storeTwoStepProof(null); throw new Error('もう一度ログインしてね。'); }
}
