// 撮影日時は既存の旅の日付判定と同じ日本時間で示す。手動で変えた順番は維持する。
export function mediaDay(value: string | null): string {
  const time = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(time)) return '撮影日がわからないもの';
  return new Date(time + 9 * 60 * 60 * 1000).toISOString().slice(0, 10).replaceAll('-', '.');
}
