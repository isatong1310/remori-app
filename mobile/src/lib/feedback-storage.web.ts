const key = 'remori.sound-and-haptics';
// 認証情報とは分け、この端末の音の設定だけを保存する。
export const feedbackStorage = {
  get: async () => typeof localStorage === 'undefined' ? null : localStorage.getItem(key),
  set: async (value: string) => { localStorage.setItem(key, value); },
};
