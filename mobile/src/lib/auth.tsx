import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { openGrantMemory } from './open-grant';
import { homeCache } from './home-cache';
import { sessionStorage } from './session-storage';
import { storeTwoStepProof, twoStepProof } from './two-step-proof';
import { pushRegistration } from './push-device';
import { createApi } from './api';

type Auth = { session: Session | null; pendingSession: Session | null; ready: boolean; error: string | null; signOut: (options?: { localOnly?: boolean }) => Promise<void> };
const Context = createContext<Auth | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [pendingSession, setPendingSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  const [error, setError] = useState<string | null>(null);
  const revision = useRef(0);
  const signOut = useCallback(async (options?: { localOnly?: boolean }) => {
    const client = supabase;
    if (client && !options?.localOnly) {
      const get = async () => { const { data, error } = await client.auth.getSession(); if (error) throw error; return data.session ? { ...data.session, twoStep: await twoStepProof(data.session) } : null; };
      const current = await get();
      if (current) {
        const api = createApi({ base: process.env.EXPO_PUBLIC_API_BASE?.trim() || 'https://remori.jp', auth: {
          getSession: get,
          refreshSession: async () => { const { error } = await client.auth.refreshSession(); if (error) throw error; return get(); },
          // 登録解除が認証失敗しても、signOutを再帰的に呼ばない。
          unauthorized: async () => {},
        } });
        await pushRegistration.logout(current.user.id, api);
      }
    }
    revision.current++;
    pushRegistration.setOwner(null);
    openGrantMemory.clear();
    homeCache.clear();
    setSession(null); setPendingSession(null);
    await storeTwoStepProof(null).catch(() => undefined);
    if (supabase) {
      try { await supabase.auth.signOut({ scope: 'local' }); }
      finally {
        // 電波がなくリモートの失効に失敗しても、この端末には残さない。
        await sessionStorage.removeItem('remori.auth');
      }
    }
  }, []);
  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let live = true;
    let receivedEvent = false;
    let userId: string | undefined;
    const receive = async (next: Session | null) => {
      const current = ++revision.current;
      const proof = await twoStepProof(next);
      if (live && current === revision.current) { pushRegistration.setOwner(proof ? next?.user.id ?? null : null); setPendingSession(proof ? null : next); setSession(proof ? next : null); setReady(true); }
    };
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, next) => {
      if (next?.user.id !== userId) { openGrantMemory.clear(); homeCache.clear(); }
      userId = next?.user.id;
      receivedEvent = true;
      if (live) void receive(next);
    });
    client.auth.getSession().then(({ data, error: failure }) => {
      if (!live) return;
      if (failure) setError('ログインを確かめられなかったよ。もう一度、試してみよう。');
      if (!receivedEvent) void receive(data.session);
    }).catch(() => {
      if (live) { setError('ログインを確かめられなかったよ。もう一度、試してみよう。'); setReady(true); }
    });
    const updateRefresh = (state: string) => {
      if (state === 'active') client.auth.startAutoRefresh();
      else client.auth.stopAutoRefresh();
    };
    updateRefresh(AppState.currentState);
    const listener = AppState.addEventListener('change', updateRefresh);
    return () => { live = false; subscription.unsubscribe(); listener.remove(); client.auth.stopAutoRefresh(); };
  }, []);
  return <Context.Provider value={{ session, pendingSession, ready, error, signOut }}>{children}</Context.Provider>;
}
export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error('AuthProvider is required');
  return value;
}
