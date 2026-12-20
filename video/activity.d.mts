import type { MaterialBook } from "../src/lib/server/cooking/material-book";
export type Activity = "bus" | "train" | "walk" | "photo" | "meal" | "telescope" | "sleep" | "study"
  | "bicycle" | "car" | "boat" | "airplane" | "coffee" | "cook" | "read" | "music" | "paint" | "picnic"
  | "hike" | "camp" | "fish" | "swim" | "surf" | "ski" | "skate" | "run" | "umbrella" | "flower"
  | "garden" | "star" | "fireworks" | "shopping" | "museum" | "temple" | "tunnel" | "beach";
export const activities: readonly Activity[];
export function activityForMedia(book: MaterialBook | null | undefined, mediaId: string, interval?: { from: number; to: number }, excluded?: readonly Activity[]): { activity: Activity; mediaId: string; evidenceId: string } | null;
export function sceneActivityBudget(): { excluded(): Activity[]; use(activity: Activity): void };
export function limitSceneActivities<T extends { at: number; duration: number; activity?: Activity; evidenceId?: string }>(cues: T[]): T[];
