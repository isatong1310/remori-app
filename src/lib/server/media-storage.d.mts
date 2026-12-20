import type { S3Client } from "@aws-sdk/client-s3";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { getSignedUrl } from "@aws-sdk/s3-request-presigner";

type Result<T> = Promise<{ data: T | null; error: Error | null }>;
type FileInfo = { size?: number; contentType?: string };
type Entry = { name: string; id: string | null; created_at?: string };
interface MediaArea {
  info(path: string): Result<FileInfo>;
  download(path: string): Result<{ text(): Promise<string> }>;
  upload(path: string, body: string | Uint8Array, options?: { contentType?: string; upsert?: boolean }): Result<unknown>;
  createSignedUrl(path: string, seconds: number): Result<{ signedUrl: string }>;
  createSignedUrls(paths: string[], seconds: number): Result<{ path: string; signedUrl: string | null }[]>;
  list(folder: string, options?: { search?: string; includeLegacy?: boolean; forSweep?: boolean }): Result<Entry[]>;
  remove(paths: string[]): Result<unknown>;
  purge(paths: string[]): Result<unknown>;
  purgeFolder(folder: string): Result<unknown>;
  createSignedUploadUrl(path: string, file: { size: number; contentType: string }): Result<{ path: string; signedUrl: string }>;
  finalizeUpload(path: string, maximum: number): Result<FileInfo>;
}
export interface MediaStorage {
  from(area: "media" | "dishes"): MediaArea;
  markErasure(memoryId: string, fileName?: string): Result<unknown>;
  eraseTrip(memoryId: string): Promise<void>;
  finishErasures(supabase: SupabaseClient): Promise<void>;
}
export function createMediaStorage(options?: {
  legacy?: SupabaseClient["storage"];
  client?: S3Client;
  sign?: typeof getSignedUrl;
  bucket?: string | (() => string | undefined);
}): MediaStorage;
export const UPLOAD_SECONDS: number;
