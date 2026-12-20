// サーバーの signals.ts と同じ選び方。両方を同じ入力で照合するテストを置く。
export function selectCoveredScenes(scenes, max, isPeak) {
  if (scenes.length <= max) return scenes;
  const chosen = new Set(scenes.filter(isPeak));
  const fill = (pool) => {
    const count = Math.min(Math.max(0, max - chosen.size), pool.length);
    for (let i = 0; i < count; i++) chosen.add(pool[count === 1 ? 0 : Math.round(i * (pool.length - 1) / (count - 1))]);
  };
  fill(scenes.filter((s) => s.said && !chosen.has(s)));
  fill(scenes.filter((s) => !chosen.has(s)));
  return scenes.filter((s) => chosen.has(s));
}

// 時差と撮影日時の出所をDBに持っていないため、朝・夜は推測しない。
// 保存された撮影日が旅の範囲内と分かるときだけ、日数の事実を添える。
export function sceneDateLabel(takenAt, memory) {
  const date = typeof takenAt === "string" ? takenAt.slice(0, 10) : "";
  const start = memory.start_date;
  const end = memory.end_date;
  const valid = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  if (!valid(date) || !valid(start) || !valid(end) || date < start || date > end || !Number.isFinite(Date.parse(takenAt))) return "";
  return `${Math.round((Date.parse(date) - Date.parse(start)) / 86400000) + 1}日目`;
}
