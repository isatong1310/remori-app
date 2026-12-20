export function captionLines(text: string, width?: number, maximum?: number): { fontSize: number; lines: string[]; width: number };
export function sceneHeadingLayout(shot: { readingLabel?: string; dateLabel?: string; peak?: boolean; reflection?: string; selectionIds?: string[] }): { label: { fontSize: number; lines: string[]; width: number }; chosen: boolean; height: number };
