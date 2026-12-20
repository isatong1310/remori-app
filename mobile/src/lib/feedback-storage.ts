import * as SecureStore from 'expo-secure-store';
const key = 'remori.sound-and-haptics';
export const feedbackStorage = {
  get: () => SecureStore.getItemAsync(key),
  set: (value: string) => SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
};
