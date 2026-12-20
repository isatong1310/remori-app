import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Screen, Heading, Note } from '../components/ui';
import { SignInFlow, type LoginServices } from './sign-in';
import type { TagTarget } from '../lib/tag-url';

// /review の開発Web専用。外部のSNS・API・NFCに接続しない。
export function LoginReview({ scenario }: { scenario: string }) {
  const platform = scenario.endsWith('ios') ? 'ios' : 'android';
  const [token, setToken] = useState<string>(), [complete, setComplete] = useState(false);
  const [requests, setRequests] = useState<unknown[]>([]);
  const scanned = useRef<((target: TagTarget | null) => void) | null>(null);
  const statusReady = useRef<(() => void) | null>(null);
  useEffect(() => {
    const command = (event: Event) => {
      const name = (event as CustomEvent<string>).detail;
      if (name === 'refresh') setToken('refreshed-review-token');
      else if (name === 'status') statusReady.current?.();
      else scanned.current?.(name === 'cancel' ? null : { kind: name === 'page' ? 'page' : 'remori', id: name === 'other' ? 'other-owner' : 'owned-remori' });
    };
    window.addEventListener('login-review', command);
    return () => window.removeEventListener('login-review', command);
  }, []);
  const io = useMemo<LoginServices>(() => {
    let attempts = 0;
    const signIn = async () => { setToken('pending-review-token'); return 'done' as const; };
    return {
      appleAvailable: async () => platform === 'ios', signInWithGoogle: signIn, signInWithApple: signIn,
      loginApi: async (path, body, accessToken) => {
        setRequests(value => [...value, { path, body, accessToken }]);
        if (path === 'status') {
          attempts++;
          if (scenario.includes('slow')) await new Promise<void>(resolve => { statusReady.current = resolve; });
          if (scenario.includes('retry') && attempts === 1) throw new Error('つながりを確かめて、もう一度試してね。');
          if (scenario.includes('expired')) return { stage: 'signedOut' };
          return { stage: scenario.includes('existing') ? 'password' : 'setup', email: 'you@example.com', requiresTag: !scenario.includes('fresh') };
        }
        if (path === 'email') return { challenge: 'review-challenge' };
        if (path === 'verify') return scenario.includes('password') ? { stage: 'complete' } : { stage: 'setup', requiresTag: true };
        if ((body as { tag?: TagTarget })?.tag?.id === 'other-owner') throw new Error('自分のREMORIの底に、スマホをかざしてね。');
        return { stage: 'complete' };
      },
      acceptLogin: async reply => { if (reply.stage === 'complete') setComplete(true); else setToken('pending-review-token'); },
      scanTag: async signal => {
        if (signal.aborted) return null;
        return new Promise(resolve => {
          const cancel = () => finish(null);
          const finish = (target: TagTarget | null) => { signal.removeEventListener('abort', cancel); scanned.current = null; resolve(target); };
          scanned.current = finish;
          signal.addEventListener('abort', cancel);
        });
      },
    };
  }, [scenario, platform]);
  return <>
    <View testID="login-review-requests" accessibilityLabel={JSON.stringify(requests)} style={{ height: 0 }} />
    {complete ? <Screen title="確認用の完了画面"><Heading>ログインできたよ。</Heading><Note>本番では、いつもの画面に進むよ。</Note></Screen> : <SignInFlow initialStep="email" platform={platform} pendingUserId={token ? 'review-user' : undefined} accessToken={token} signOut={async () => setToken(undefined)} io={io} />}
  </>;
}
