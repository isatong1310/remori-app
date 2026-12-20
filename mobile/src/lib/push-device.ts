import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { sessionStorage } from './session-storage';
import { PushRegistration, type PushDevice } from './push-registration';

const allowed = (value: Notifications.NotificationPermissionsStatus) => value.granted || value.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
const device: PushDevice = {
  platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : null,
  permission: async () => allowed(await Notifications.getPermissionsAsync()),
  request: async () => {
    // Android 13以降は、許可を聞く前にチャンネルが必要。起動時には作らない。
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('video-ready', { name: '思い出の動画', importance: Notifications.AndroidImportance.DEFAULT });
    const current = await Notifications.getPermissionsAsync();
    if (allowed(current)) return true;
    if (!current.canAskAgain) return false;
    return allowed(await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } }));
  },
  token: async () => {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (typeof projectId !== 'string') throw new Error('通知の設定を確かめられませんでした');
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  },
  dismiss: async () => { await Notifications.dismissAllNotificationsAsync(); await Notifications.clearLastNotificationResponseAsync(); },
};
export const pushRegistration = new PushRegistration(sessionStorage, device);
export { Notifications };
