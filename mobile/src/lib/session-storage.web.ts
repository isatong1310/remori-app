import type { KeyValueStore } from './chunk-storage';

// Webは画面確認用。Keychainの代わりにブラウザへ資格情報を書き残さない。
const values = new Map<string, string>();
export const sessionStorage: KeyValueStore = {
  getItem: async (key) => values.get(key) ?? null,
  setItem: async (key, value) => { values.set(key, value); },
  removeItem: async (key) => { values.delete(key); },
};
