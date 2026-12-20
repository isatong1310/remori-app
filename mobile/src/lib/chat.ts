export type Reaction = 'yes' | 'partly' | 'no';
export type ChatItem =
  | { kind: 'memoreat' | 'me'; text: string }
  | { kind: 'insight'; id: string; label: string; sentence: string; inner?: string; reaction: Reaction | null };
export type ChatRequest =
  | { kind: 'start' }
  | { kind: 'message'; text: string }
  | { kind: 'wrap' }
  | { kind: 'reaction'; insightId: string; reaction: Reaction; words?: string };
// 「そろそろ結ぶ」（会話を短く終える。サーバーの turn.ts の WRAP_LABEL と同じ言葉）。3回話したあと、「この旅のあなた」が出るまで出す
export const WRAP_LABEL = 'そろそろ結びたい';
export const canWrap = (items: ChatItem[]) => !items.some((item) => item.kind === 'insight') && items.filter((item) => item.kind === 'me').length >= 3 && !items.some((item) => item.kind === 'me' && item.text === WRAP_LABEL);
export const REACTION_LABELS: Record<Reaction, string> = { yes: '合ってる', partly: 'ちょっと違う', no: '違う' };
export const CHAT_DISCONNECTED = 'つながりが、少し途切れたみたい。話が届いているか、もう一度確かめてね。';
export const CHAT_FAILED = 'うまく返せなかったみたい。もう一度、聞かせてくれる？';
export function chatContent(text: string, count: number) {
  const match = text.match(/\[\[photo:(\d+)\]\]/);
  const number = match ? Number(match[1]) : 0;
  const choices = text.match(/\[\[choices:([^\]]*)\]\]/)?.[1]?.split('|').map((c) => c.trim()).filter((c) => c && c.length <= 20).slice(0, 3) ?? [];
  return {
    photo: Number.isSafeInteger(number) && number > 0 && number <= count ? number : null,
    pick: text.includes('[[pick]]'),
    choices,
    words: text.replace(/\[\[(?:photo:\d+|pick|choices:[^\]]*)\]\]/g, '').replace(/\[\[[^\]]*\]?$/, '').trim(),
  };
}
// 1問ずつのカード：いまの問い（REMORIのいちばん新しい発言から後ろ）と、その前の話（畳む）
export function splitTalk(items: ChatItem[]) {
  let at = -1;
  items.forEach((item, index) => { if (item.kind === 'memoreat') at = index; });
  return at < 0 ? { history: [] as ChatItem[], current: items } : { history: items.slice(0, at), current: items.slice(at) };
}
export const waitingForReaction = (items: ChatItem[]) => items.some((item) => item.kind === 'insight' && item.reaction === null);
export function talkProgress(items: ChatItem[], finished = false) {
  const replies = items.filter((item) => item.kind === 'me').length;
  const insight = items.find((item) => item.kind === 'insight');
  // 会話は6〜8往復が目安（10/23 社長「14回は結構長い」）
  const ratio = finished ? 1 : !insight ? Math.min(.85, replies / 7) : insight.reaction === null ? .9 : .97;
  const stage = finished ? 'bound' : !insight ? 'approach' : insight.reaction === null ? 'cross' : 'loop';
  return { replies, ratio, stage, reach: stage === 'approach' ? .08 + ratio * .92 : 1, loop: stage === 'loop' || stage === 'bound' };
}
