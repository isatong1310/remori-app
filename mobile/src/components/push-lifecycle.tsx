import { useEffect } from 'react';
import { AppState } from 'react-native';
import { router, useRootNavigationState } from 'expo-router';
import { useAuth } from '../lib/auth';
import { useAppApi } from '../lib/use-api';
import { Notifications, pushRegistration } from '../lib/push-device';
import { notificationTarget } from '../lib/push-response';
import { openGrantMemory } from '../lib/open-grant';

export function PushLifecycle() {
  const { session, ready } = useAuth(), api = useAppApi(), navigation = useRootNavigationState();
  const ownerId = session?.user.id;
  useEffect(() => {
    Notifications.setNotificationHandler({ handleNotification: async notification => {
      const data = notification.request.content.data;
      const show = !!ownerId && data?.kind === 'video-ready' && data.ownerId === ownerId;
      return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
    } });
    return () => Notifications.setNotificationHandler(null);
  }, [ownerId]);
  useEffect(() => {
    if (!ready || !navigation?.key) return;
    let alive = true;
    const handled = new Set<string>();
    const receive = (response: Notifications.NotificationResponse) => {
      if (!alive || !ownerId) return; // 冷起動でログインを待つ間は、最後の通知を残す。
      const target = notificationTarget(response, Notifications.DEFAULT_ACTION_IDENTIFIER);
      if (!target || handled.has(target.requestId)) return;
      handled.add(target.requestId);
      void Notifications.clearLastNotificationResponseAsync().catch(() => {});
      if (target.ownerId !== ownerId) return;
      // 通知をタッチの代わりにはしない。前の30分のしるしも使わず案内へ。
      openGrantMemory.clear();
      router.push({ pathname: '/p/[pageId]', params: { pageId: target.pageId, visit: target.requestId } });
    };
    const listener = Notifications.addNotificationResponseReceivedListener(receive);
    void Notifications.getLastNotificationResponseAsync().then(value => { if (value) receive(value); }).catch(() => {});
    return () => { alive = false; listener.remove(); };
  }, [ownerId, ready, navigation?.key]);
  useEffect(() => {
    if (!ownerId) return;
    const sync = () => { void pushRegistration.sync(ownerId, api).catch(() => {}); };
    sync();
    const state = AppState.addEventListener('change', value => { if (value === 'active') sync(); });
    const token = Notifications.addPushTokenListener(sync);
    return () => { state.remove(); token.remove(); };
  }, [ownerId, api]);
  return null;
}
