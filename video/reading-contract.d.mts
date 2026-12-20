export type ReadingMedia = { id: string; kind: 'photo' | 'video'; url?: string; durationSec?: number | null };
export type Point = { x: number; y: number };
export type Interval = { from: number; to: number };
export type ClipReading = {
  durationSec: number; summary: string; label?: string; sure: boolean; notice: string;
  moments: (Interval & { what: string; energy: number; sure: boolean })[];
  best: Interval | null; face: Point | null; sharp_at: number | null;
  speech: (Interval & { text: string; sure: boolean })[]; hasAudio: boolean;
  volume: { at: number; db: number }[];
};
export type PhotoReading = {
  what: string; label?: string; sure: boolean; subject: (Point & { w: number; h: number }) | null;
  detail: (Point & { what: string }) | null; energy: number; people: number | null; colors: string[];
};
export type ReadingMetrics = { elapsedMs: number; frames: number; transcribedSeconds: number; estimatedUsd: number; model?: string; inputTokens?: number; outputTokens?: number };
export type MediaReading = { version: 1; status: 'ready' | 'partial' | 'unavailable'; clips: Record<string, ClipReading>; photos: Record<string, PhotoReading>; unread: string[]; metrics: ReadingMetrics };
export type ReadingLimits = { maxMedia: number; maxVideos: number; sampleEverySec: number; maxClipSec: number; maxFramesPerClip: number; maxFrames: number; maxBytes: number; maxResponseBytes: number; maxMs: number; workerMs: number; maxUsd: number; maxOutputTokens: number; inputUsdPerMillion: number; outputUsdPerMillion: number; transcribeUsdPerSec: number };
export const READING_LIMITS: Readonly<ReadingLimits>;
export function finite(value: unknown, fallback?: number): number;
export function clamp(value: unknown, low: number, high: number): number;
export function readingLimits(overrides?: Partial<ReadingLimits>): ReadingLimits;
export function readingMedia(media: readonly ReadingMedia[], limits?: ReadingLimits): ReadingMedia[];
export function unavailableReading(media: readonly ReadingMedia[], metrics?: Partial<ReadingMetrics>): MediaReading;
export function sanitizeReading(raw: unknown, media: readonly ReadingMedia[], limits?: ReadingLimits): MediaReading;
