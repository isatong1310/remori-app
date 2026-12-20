// 構造化JSONのitemsから、閉じた項目だけを読む。途中の文や括弧を枚数に数えない。
export function completedPrepItems(snapshot: string): unknown[] {
  const start = /"items"\s*:\s*\[/.exec(snapshot);
  if (!start) return [];
  const items: unknown[] = [];
  let depth = 0, quoted = false, escaped = false, from = -1;
  for (let i = start.index + start[0].length; i < snapshot.length; i++) {
    const char = snapshot[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') { quoted = true; continue; }
    if (char === '{') { if (depth === 0) from = i; depth++; }
    if (char === '}') {
      depth--;
      if (depth === 0 && from >= 0) {
        try { items.push(JSON.parse(snapshot.slice(from, i + 1))); } catch { return items; }
        from = -1;
      }
    }
    if (char === ']' && depth === 0) break;
  }
  return items;
}
export type PrepProgress = { completed: number; total: number; current: number | null };
