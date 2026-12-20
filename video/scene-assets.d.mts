import type { Activity } from './activity.mjs';
export function sceneAsset(activity: unknown, files: readonly { name: string; sizeInBytes: number }[] | undefined): string | null;
export function scenePerformance(activity: Activity, progress: number, illustrated: boolean): { pose: string; x: number; y: number; angle: number; scale: number; origin: string };
