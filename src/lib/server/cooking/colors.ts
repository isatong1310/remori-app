// この旅の色・覚えている色の言葉（visuals.ts と turn.ts の両方で使うので、ここに1か所）。色の値は video/src/theme.ts。
export const TRIP_COLORS = {
  mizuiro: ["水色", "みずいろ", "エメラルド", "ターコイズ"],
  ao: ["青い", "青く", "青空", "真っ青", "ブルー"],
  midori: ["緑", "みどり", "グリーン"],
  yuyake: ["夕焼け", "夕日", "夕陽", "オレンジ", "茜"],
  sakura: ["桜", "ピンク", "桃色"],
  kiiro: ["黄色", "黄金", "イエロー", "菜の花"],
  momiji: ["紅葉", "赤い", "真っ赤"],
  murasaki: ["紫", "ラベンダー"],
  shiro: ["雪", "真っ白", "白い"],
  kon: ["星空", "夜空", "紺"],
} as const;
export type TripColor = keyof typeof TRIP_COLORS;
export const TRIP_COLOR_KEYS = Object.keys(TRIP_COLORS) as TripColor[];
// 色の言葉すべて（長いものから。写真メモとの重なりを数えるときに、色の言葉を除くため）
export const COLOR_WORDS: string[] = (Object.values(TRIP_COLORS) as readonly (readonly string[])[]).flat().sort((a, b) => b.length - a.length);
