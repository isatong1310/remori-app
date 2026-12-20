import 'react-native-url-polyfill/auto';
import { createClient, processLock } from '@supabase/supabase-js';
import { sessionStorage } from './session-storage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const supabase = url && key ? createClient(url, key, {
  // flowType 'pkce'：Googleのログインで、戻ってきた番号（code）を自分の端末でだけ交換できるようにする（メールの6桁のログインはそのまま使える）
  auth: { storage: sessionStorage, storageKey: 'remori.auth', autoRefreshToken: true, persistSession: true, detectSessionInUrl: false, lock: processLock, flowType: 'pkce' },
}) : null;
