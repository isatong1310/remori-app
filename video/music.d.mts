import type { EditPlan } from './edit-plan.mjs';
export type MusicMood = 'warm' | 'bright' | 'calm' | 'none';
export const MUSIC_CHOICES: readonly MusicMood[];
export function normalizeMusic(value?: unknown): MusicMood;
export function musicTrack(value?: unknown): string | null;
export function musicVolumeAt(edit: EditPlan, seconds: number): number;
