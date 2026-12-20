import { chatContent, REACTION_LABELS, WRAP_LABEL, type ChatItem, type Reaction } from './chat';
import type { TripSummary } from './page';
import type { TalkItem } from './talk';

export type ThreadWord = { id: string; messageIndex: number; order: number; text: string; photo: number | null; correction: boolean };
export type ThreadFinding = { id: string; label: string; sentence: string; reaction: Reaction | null; quotedWordIds: string[]; correction: string };

// 保存済みchatItemsはサーバーの操作ラベル、送信直後はmobileのラベルを返す。
// 仮説直後の反応操作だけに使い、普通の発言の意味をこの表で判定しない。
const SAVED_REACTION_LABELS: Record<Reaction, string> = { yes: '合ってる！', partly: 'ちょっと違うかも', no: '違うかな' };

// たとえ話には仮説の確認はない。冒頭の参加ボタンを除き、実際の発言だけを同じ記録へ。
export function talkThreadMessages(items: TalkItem[]): ChatItem[] {
  return items.flatMap<ChatItem>((item, index) => item.kind === 'offer' || (index === 1 && item.kind === 'me' && item.text === 'いいよ')
    ? [] : [{ kind: item.kind === 'me' ? 'me' : 'memoreat', text: item.text }]);
}

// 線は話した順。発言の似た意味や気持ちを判定して、つながりを作らない。
export function conversationThread(items: ChatItem[], mediaCount: number) {
  const words: ThreadWord[] = [];
  let lastInsight: Extract<ChatItem, { kind: 'insight' }> | undefined;
  let correction = '';
  let insightIndex = -1, reactionHandled = false;
  for (const [index, item] of items.entries()) {
    if (item.kind === 'insight') { lastInsight = item; insightIndex = index; correction = ''; reactionHandled = false; continue; }
    if (item.kind !== 'me') continue;
    const content = chatContent(item.text, mediaCount);
    if (content.words === WRAP_LABEL) continue;
    const response = !reactionHandled && lastInsight?.reaction
      ? [REACTION_LABELS[lastInsight.reaction], SAVED_REACTION_LABELS[lastInsight.reaction]].find(label => content.words === label || content.words.startsWith(label + '\n')) ?? '' : '';
    const isReaction = !!response;
    if (lastInsight) reactionHandled = true;
    const text = isReaction ? content.words.slice(response.length).trim() : content.words;
    if (isReaction && lastInsight?.reaction !== 'yes') correction = text;
    if (!text && !content.photo) continue;
    words.push({ id: `word-${index}`, messageIndex: index, order: words.length + 1, text, photo: content.photo, correction: isReaction && lastInsight?.reaction !== 'yes' });
  }
  // 非表示のevidenceは現行chat APIにない。表示文が実際に引用した原文だけを結ぶ。
  // 「似ている」や原文があることを、仮説の意味が正しい証拠にはしない。
  const quotations = lastInsight ? Array.from(lastInsight.sentence.matchAll(/「([^「」]+)」/g), match => match[1]).filter(text => text.length >= 2) : [];
  const finding: ThreadFinding | null = lastInsight ? {
    id: lastInsight.id, label: lastInsight.label, sentence: lastInsight.sentence, reaction: lastInsight.reaction,
    quotedWordIds: lastInsight.reaction === 'no' || lastInsight.reaction === 'partly' ? [] : words.filter(word => word.messageIndex < insightIndex && quotations.some(quote => word.text.includes(quote))).map(word => word.id),
    correction,
  } : null;
  return { words, finding };
}

// 本人の「ちょっと違う」は元のラベルへの合意ではない。言い直しだけを残す。
export function tripDiscovery(summary: TripSummary) {
  const self = summary.self;
  if (!self) return null;
  if (self.reaction === 'yes') return { state: 'confirmed' as const, title: 'いっしょに確かめたこと', text: self.label };
  if (self.reaction === 'no' || self.reaction === 'partly') return {
    state: 'corrected' as const, title: self.words ? 'きみが言い直したこと' : 'きみの答え', text: self.words || REACTION_LABELS[self.reaction],
  };
  return { state: 'unconfirmed' as const, title: 'まだ確かめていないこと', text: self.label };
}
