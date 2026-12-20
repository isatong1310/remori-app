import { wordPages } from './edit-plan.mjs';

// 改ページと行折り返しは別。ブラウザに任せず、語尾を含む同じ単位で行を組む。
// 全角1字を1emとする保守的な幅。句読点・英字が細くても行を詰め直さない。
export function captionLines(text, width = 952, maximum = 66) {
  let fontSize = maximum, lines;
  for (;;) {
    lines = wordPages(text, Math.max(1, Math.floor(width / fontSize)));
    if ((lines.length <= 3 && lines.every(line => [...line].length * fontSize <= width)) || fontSize <= 36) break;
    fontSize -= 2;
  }
  // URLやひらがなの連続など、単語として分けられない原文も実際の行数へ展開する。
  // CSSだけで折り返すと、字幕・登録情報に確保する高さと表示が食い違う。
  const capacity = Math.max(1, Math.floor(width / fontSize));
  lines = lines.flatMap(line => {
    const rows = []; let row = '';
    for (const character of line) {
      if ([...row].length === capacity) { rows.push(row); row = ''; }
      row += character;
      if (character === '\n') { rows.push(row); row = ''; }
    }
    if (row) rows.push(row);
    return rows;
  });
  return { fontSize, lines, width };
}

// 360px幅のスマホでも場面名が約21pxで読める大きさ。日付を横に押し込まず下へ分ける。
// 描画と同じ行分けから高さを決め、長い場面名でも写真・雲と重ねない。
export function sceneHeadingLayout(shot) {
  const label = captionLines(shot.readingLabel ?? '', 950, 64);
  const chosen = !!(shot.peak && !shot.reflection && shot.selectionIds?.length);
  const hasLabel = label.lines.length > 0;
  const height = 54 + (chosen ? 54 : 0) + (hasLabel ? label.lines.length * label.fontSize * 1.25 : 0)
    + (shot.dateLabel ? (hasLabel ? 12 : 0) + 46 : 0) + 32;
  return { label, chosen, height: Math.max(180, height) };
}
