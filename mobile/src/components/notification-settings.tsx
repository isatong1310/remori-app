import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, View } from 'react-native';
import { Button, ErrorLine, Note, Text, TextButton } from './journey-ui';
import type { CallApi } from '../lib/api';
import { pushRegistration } from '../lib/push-device';
import type { PushRegistration } from '../lib/push-registration';

export function NotificationSettings({ userId, api, registration = pushRegistration }: { userId: string; api: CallApi; registration?: PushRegistration }) {
  const [status, setStatus] = useState<Awaited<ReturnType<PushRegistration['status']>> | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const mounted = useRef(false), pending = useRef(false);
  const refresh = useCallback(() => Promise.resolve().then(() => registration.status(userId)).then(value => {
    if (mounted.current) { setStatus(value); setError(null); }
  }).catch(() => { if (mounted.current) setError('通知の設定を、いまは確かめられないよ。'); }), [userId, registration]);
  useEffect(() => {
    mounted.current = true;
    void refresh();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') { void registration.sync(userId, api).then(refresh).catch(refresh); } });
    return () => { mounted.current = false; listener.remove(); };
  }, [userId, api, registration, refresh]);
  async function choose(yes: boolean) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError(null);
    try { await registration.choose(userId, yes, api); const value = await registration.status(userId); if (mounted.current) setStatus(value); }
    catch { if (mounted.current) setError('設定が届かなかったよ。もう一度、試してね。'); }
    finally { pending.current = false; if (mounted.current) setBusy(false); }
  }
  return <View testID="notification-settings" style={{gap:10}}>
    <Text accessibilityRole="header" style={{fontSize:18}}>完成の知らせ</Text>
    <Note>{status === 'on' ? '動画ができたら、知らせるよ。' : status === 'blocked' ? 'スマホの設定で、通知が止まっているよ。' : status === 'off' ? '今は、知らせない設定だよ。' : status === 'unavailable' ? '完成の知らせは、スマホのアプリで選べるよ。' : status === 'unanswered' ? '動画ができたら知らせるか、ここで選べるよ。' : error ? '設定を変えずに、もう一度確かめられるよ。' : '通知の設定を、確かめているよ。'}</Note>
    {status === 'blocked' ? <><Button secondary disabled={busy} onPress={() => void Linking.openSettings().catch(() => setError('スマホの設定を開いて、通知を確かめてね。'))}>スマホの通知設定を開く</Button><TextButton disabled={busy} onPress={() => void choose(false)}>知らせを受け取らない</TextButton></>
      : status === 'on' || status === 'off' || status === 'unanswered' ? <Button secondary busy={busy} onPress={() => void choose(status !== 'on')}>{status === 'on' ? '知らせを受け取らない' : '知らせを受け取る'}</Button>
      : !status && error ? <Button secondary onPress={() => void refresh()}>通知の設定を読み直す</Button> : null}
    <ErrorLine>{error}</ErrorLine>
  </View>;
}
