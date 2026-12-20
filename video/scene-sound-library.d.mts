import type { Activity } from './activity.mjs';

export type SceneSoundTake = {
  file: string;
  seconds: number;
  hitAt: number;
  sourceId: string;
  sourceIds: string[];
  sourcePeak: number;
  sha256: string;
  method: string;
};

export const sceneSoundLibrary: Record<Activity, {
  anchorProgress: number;
  description: string;
  takes: SceneSoundTake[];
}>;
