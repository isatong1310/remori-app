import { useMemo } from 'react';
import { fetch as streamFetch } from 'expo/fetch';
import { useAuth } from './auth';
import { ApiError, createApi, networkMessage } from './api';
import { supabase } from './supabase';
import { twoStepProof } from './two-step-proof';
export function useAppApi(onUnauthorized?: (error: ApiError) => void) {
  const {signOut}=useAuth();
  const api = useMemo(() => createApi({
    base: process.env.EXPO_PUBLIC_API_BASE?.trim() || 'https://remori.jp',
    streamFetcher: streamFetch as typeof fetch,
    auth: {
      async getSession() {
        if (!supabase) return null;
        const { data, error } = await supabase.auth.getSession();
        if (error) throw new ApiError(networkMessage, 0);
        return data.session ? { ...data.session, twoStep: await twoStepProof(data.session) } : null;
      },
      async refreshSession() {
        if (!supabase) return null;
        const { data, error } = await supabase.auth.refreshSession();
        if (error && (!error.status || error.status >= 500)) throw new ApiError(networkMessage, 0);
        return error || !data.session ? null : { ...data.session, twoStep: await twoStepProof(data.session) };
      },
      unauthorized: async error => { if (error) onUnauthorized?.(error); await signOut({ localOnly: true }); },
    },
  }), [signOut, onUnauthorized]);
  return api;
}
