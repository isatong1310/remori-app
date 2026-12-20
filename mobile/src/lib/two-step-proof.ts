import type { Session } from '@supabase/supabase-js';
import { sessionStorage } from './session-storage';
const key = 'remori.two-step';
let token: string | null = null, loaded = false, revision = 0;
function payload(value: string, index: number) {
  try { return JSON.parse(atob(value.split('.')[index].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return null; }
}
export async function twoStepProof(session: Pick<Session, 'access_token' | 'user'> | null): Promise<string | null> {
  if (!loaded) {
    const current = revision, saved = await sessionStorage.getItem(key).catch(() => null);
    if (current === revision) { token = saved; loaded = true; }
  }
  if (!token || !session) return null;
  const proof = payload(token, 0), claims = payload(session.access_token, 1);
  return proof?.purpose === 'complete' && proof.uid === session.user.id && proof.sid === claims?.session_id && proof.exp > Date.now() / 1000 ? token : null;
}
export async function storeTwoStepProof(value: string | null) {
  revision++; token = value; loaded = true;
  if (value) await sessionStorage.setItem(key, value); else await sessionStorage.removeItem(key);
}
