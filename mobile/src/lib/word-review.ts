import type { ChatItem } from './chat';

export type MoviePreferences = { pace: 'natural' | 'brisk' | 'gentle'; length: 'auto' | 'short' | 'full'; music?: 'warm' | 'bright' | 'calm' | 'none' };
export type MovieInsight = { label: string; sentence: string };
export function moviePreferences(value?: Partial<MoviePreferences>): MoviePreferences {
  return { pace: value?.pace === 'brisk' || value?.pace === 'gentle' ? value.pace : 'natural', length: value?.length === 'short' || value?.length === 'full' ? value.length : 'auto',
    ...(value?.music && ['warm', 'bright', 'calm', 'none'].includes(value.music) ? { music: value.music } : {}) };
}

// 前のyesを、あとから否定した別の仮説へ持ち越さない。
export function confirmedMovieInsight(items: ChatItem[]): MovieInsight | undefined {
  const last = [...items].reverse().find(item => item.kind === 'insight');
  return last?.kind === 'insight' && last.reaction === 'yes' ? { label: last.label, sentence: last.sentence } : undefined;
}

export type WordReview = {
  version: 1; state: 'pending' | 'confirmed'; quote: string; keep_quote: string;
  original: { quote: string; keep_quote: string }; candidates: string[]; edited: boolean;
  speech?: { id: string; mediaId: string; from: number; to: number; text: string; confirmed: boolean }[];
  preferences?: MoviePreferences;
  insight?: MovieInsight;
};
export type ReviewWords = Pick<WordReview, 'quote' | 'keep_quote'> & {
  speech?: { id: string; text: string; confirmed: boolean }[];
  preferences?: MoviePreferences;
};

// 聞き取れなかった声は空欄から。本人が確かめた言葉だけを戻す。
export function initialReviewWords(review: WordReview): ReviewWords {
  return {
    quote: review.quote, keep_quote: review.keep_quote,
    ...(review.preferences ? { preferences: moviePreferences(review.preferences) } : {}),
    ...(review.speech?.length ? { speech: review.speech.slice(0, 3).map(item => ({
      id: item.id, text: item.confirmed ? item.text : '', confirmed: item.confirmed && !!item.text.trim(),
    })) } : {}),
  };
}

export function updateReviewedSpeech(words: ReviewWords, review: WordReview, id: string, text: string): ReviewWords {
  const allowed = review.speech?.slice(0, 3) ?? [];
  if (!allowed.some(item => item.id === id)) return words;
  return { ...words, speech: allowed.map(item => item.id === id
    ? { id, text, confirmed: !!text.trim() }
    : words.speech?.find(saved => saved.id === item.id) ?? { id: item.id, text: '', confirmed: false }) };
}

// 遅い保存が、あとから直した言葉を上書きしない。確認も同じ列の最後で行う。
export function wordReviewWriter(write: (words: ReviewWords, confirm: boolean) => Promise<unknown>) {
  let tail = Promise.resolve<unknown>(undefined);
  return (words: ReviewWords, confirm = false) => {
    const snapshot = { ...words, ...(words.preferences ? { preferences: moviePreferences(words.preferences) } : {}), ...(words.speech ? { speech: words.speech.map(item => ({ ...item })) } : {}) };
    const result = tail.catch(() => undefined).then(() => write(snapshot, confirm));
    tail = result;
    return result;
  };
}
