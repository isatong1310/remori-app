import { videoPreferences, type VideoPreferences } from "../../../../video/edit-plan.mjs";
import { editWordReview, type WordReview, type SpeechEdit } from "@/lib/word-review";

// 既存planのJSONへ任意の希望を添える。古いアプリが省略しても保存済みの選択を失わない。
export function reviewVideoPreferences(review: WordReview, words: { quote: string; keep_quote: string; speech?: SpeechEdit[]; preferences?: VideoPreferences }, confirm: boolean) {
  const previous = review as WordReview & { preferences?: VideoPreferences };
  const preferences = words.preferences ? { ...previous.preferences, ...words.preferences,
    ...(words.preferences.music === undefined && previous.preferences?.music !== undefined ? { music: previous.preferences.music } : {}) } : previous.preferences;
  return { ...editWordReview(review, words, confirm), preferences: videoPreferences(preferences) };
}
