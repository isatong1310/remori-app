import { MEDIA_LIMITS, unreadable } from './collection';

export class MediaPreparationError extends Error {}
export function mediaPreparationMessage(error: unknown, kind: 'photo' | 'video') {
  if (error instanceof MediaPreparationError) return error.message;
  return kind === 'video' ? '動画を開けなかったよ。写真アプリで再生できるか確かめて、もう一度選んでね。' : unreadable;
}

export function photoResize(width: number, height: number) {
  if (!(width > 0 && height > 0)) throw new MediaPreparationError('写真の大きさを確かめられなかったよ。別の写真を選んでね。');
  return width >= height ? { width: Math.min(width, 2048) } : { height: Math.min(height, 2048) };
}
// 30秒でも映像は約30MB。音声・容器の分も50MBの内側に収める。
export const videoProfiles = [{ maxSize: 1920, bitrate: 8_000_000 }, { maxSize: 1280, bitrate: 4_000_000 }];
export async function compressVideoToFit(uri: string, compress: (uri: string, profile: typeof videoProfiles[number]) => Promise<string>, size: (uri: string) => number, discard: (uri: string) => void) {
  for (const profile of videoProfiles) {
    const result = await compress(uri, profile);
    if (size(result) > 0 && size(result) <= MEDIA_LIMITS.maxFileBytes) return result;
    if (result !== uri) discard(result);
  }
  throw new MediaPreparationError('この動画は送れなかったので、写真アプリで少し短くして、もう一度選んでね。');
}
