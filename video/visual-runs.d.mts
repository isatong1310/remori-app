import type { EditShot } from './edit-plan.mjs';
export function visualShots(shots: EditShot[]): EditShot[];
export function mediaRuns(shots: EditShot[]): { mediaId: string; at: number; duration: number }[];
