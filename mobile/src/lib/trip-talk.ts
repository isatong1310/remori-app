import type { ChatItem } from './chat';

// 本人の送信と、それに続く返事をひとまとまりにする。本文や引用は加工しない。
export function splitTripTalk(items: ChatItem[]) {
  const latestMe = items.findLastIndex(item => item.kind === 'me');
  const start = Math.max(0, latestMe);
  return { history: items.slice(0, start), current: items.slice(start) };
}

// 確定した出来事だけを使う。往復の目安を残り質問数や割合には置き換えない。
export function tripTalkStage(items: ChatItem[], finished = false) {
  return finished ? 2 : items.some(item => item.kind === 'insight') ? 1 : 0;
}
