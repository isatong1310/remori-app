// 画面に表示する会話の1件（サーバー・ブラウザ共通）。
export type ChatItem =
  | { kind: "memoreat"; text: string }
  | { kind: "me"; text: string }
  | { kind: "insight"; id: string; label: string; sentence: string; inner?: string; reaction: "yes" | "partly" | "no" | null };
