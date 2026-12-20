export function selectCoveredScenes<T extends { said?: boolean }>(scenes: T[], max: number, isPeak: (scene: T) => boolean): T[];
export function sceneDateLabel(takenAt: string | null | undefined, memory: { start_date?: string | null; end_date?: string | null }): string;
