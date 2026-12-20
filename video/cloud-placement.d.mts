export type CloudSide = 'left' | 'right';
export type CloudFrame = { left: number; top: number; width: number; height: number };
export type CloudTrack = { zone: string; width: number; top: number; from: number; speed: number; opacity: number; delay: number };
export const CLOUD_ART: Readonly<{ size: number; x: number; y: number; width: number; height: number }>;
export function cloudLayout(input: { frame: CloudFrame; top: number; bottom: number; index?: number; quiet?: boolean; width?: number }): CloudTrack[];
export function cloudPhase(seconds: number, duration: number): { pass: number; seconds: number; duration: number };
export function cloudPosition(track: CloudTrack, seconds: number, duration: number): { left: number; top: number; width: number; opacity: number };
