import type Anthropic from '@anthropic-ai/sdk';
import { keepState } from './turn';

export type Quality = {
  selected_count: number; scene_count: number; said_scene_count: number;
  keep_quote: number; keep_asked: number; words_edited: number; turn_count: number;
};

// 本人の返事を1メッセージ1往復と数える。反応ボタンは含め、開始・結ぶ合図は除く。
// 複数のtool_resultに同じ返事が入っていても二重に数えない。本文やIDは返さない。
export function planQuality({ selectedCount, scenes, keepQuote, history, edited = false }: {
  selectedCount: number; scenes: { media_id: string; said: boolean; caption: string }[];
  keepQuote: string; history: Anthropic.Beta.BetaMessageParam[]; edited?: boolean;
}): Quality {
  const shown = [...new Map(scenes.map(scene => [scene.media_id, scene])).values()];
  const turns = history.filter(message => message.role === 'user' &&
    (typeof message.content === 'string' ? [message.content] : message.content.flatMap(block =>
      block.type === 'text' ? [block.text] : block.type === 'tool_result' && typeof block.content === 'string' ? [block.content] : []))
      .some(text => text.trim() && !/^【(?:開始|結ぶ)】/u.test(text))).length;
  return { selected_count: selectedCount, scene_count: shown.length,
    said_scene_count: shown.filter(scene => scene.said && scene.caption.trim()).length,
    keep_quote: Number(!!keepQuote.trim()), keep_asked: Number(keepState(history).asked),
    words_edited: Number(edited), turn_count: turns };
}

// 本人の修正後に変わる2項目だけを更新。古い構成へ数字を推測して足さない。
export function reviewedQuality(value: unknown, keepQuote: string, edited: boolean): Quality | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const keys = ['selected_count', 'scene_count', 'said_scene_count', 'keep_quote', 'keep_asked', 'words_edited', 'turn_count'] as const;
  const q = value as Quality;
  if (!keys.every(key => Number.isInteger(q[key]) && q[key] >= 0)) return undefined;
  return { selected_count: q.selected_count, scene_count: q.scene_count, said_scene_count: q.said_scene_count,
    keep_quote: Number(!!keepQuote.trim()), keep_asked: q.keep_asked, words_edited: Number(edited), turn_count: q.turn_count };
}
