// 旅の基本ルール（サーバー・ブラウザの両方で使う）。

export type MemoryStatus = "registered" | "collecting" | "cooking" | "simmering" | "served";
export type Companions = "solo" | "friends" | "partner" | "family" | "other";
export type TripMode = "short" | "long";

export const COMPANION_LABELS: Record<Companions, string> = {
  solo: "ひとり",
  friends: "友だち",
  partner: "大切な人",
  family: "家族",
  other: "その他",
};

// 短期（気づき・変化）は最大4泊5日まで。6日以上は「長期」（自己理解を深める対話）。
export const LONG_TRIP_MIN_DAYS = 6;

export function tripDays(startDate: string, endDate: string): number {
  const start = Date.parse(startDate);
  const end = Date.parse(endDate);
  return Math.round((end - start) / 86_400_000) + 1;
}

export function tripMode(startDate: string, endDate: string): TripMode {
  return tripDays(startDate, endDate) >= LONG_TRIP_MIN_DAYS ? "long" : "short";
}

// 選べる写真・動画の上限。社長 10/15「写真、動画の制限をつけた方がいい」。
// 社長10/31：選ぶ材料はあわせて20まで。動画の8場面・写真の準備の回数は変えない。
export const MEDIA_LIMITS = {
  maxItems: 20,
  maxPhotos: 20,
  maxVideos: 3,
  maxVideoSeconds: 30,
  // 1件50MiBを安全上限として維持。30秒動画と配布済み版に合わせ、包装を展開する際のメモリも制限する。
  maxFileBytes: 50 * 1024 * 1024,
};

// アップロードURLと登録時の検査で、同じ種類・拡張子を使う。
export const MEDIA_TYPES: Record<string, { kind: "photo" | "video"; extension: string }> = {
  "image/jpeg": { kind: "photo", extension: "jpg" },
  "image/png": { kind: "photo", extension: "png" },
  "image/webp": { kind: "photo", extension: "webp" },
  "image/gif": { kind: "photo", extension: "gif" },
  "image/heic": { kind: "photo", extension: "heic" },
  "image/heif": { kind: "photo", extension: "heif" },
  "video/mp4": { kind: "video", extension: "mp4" },
  "video/quicktime": { kind: "video", extension: "mov" },
  "video/webm": { kind: "video", extension: "webm" },
};
