import { emptyDraft } from './collection';
import type { MediaDevice } from './media-device-types';
// Webは見本のみ。端末の選択とファイル保管はiOS/Androidの実装へ渡す。
export function createMediaDevice(_userId: string, _pageId: string): MediaDevice {
  return { load:async () => emptyDraft(),save:async () => {},pick:async () => ({items:[],messages:[]}),put:async () => { throw new Error('画面見本では送信しないよ。'); },discard:async () => {} };
}
