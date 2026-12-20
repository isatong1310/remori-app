import { PushRegistration } from './push-registration';
import { sessionStorage } from './session-storage';

// Webの画面確認から、OSの通知・本物の宛先取得を呼ばない。
export const pushRegistration = new PushRegistration(sessionStorage, {
  platform: null, permission: async () => false, request: async () => false,
  token: async () => { throw new Error('Webでは通知を登録しません'); }, dismiss: async () => {},
});
