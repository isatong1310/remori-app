import { readingLimits, readingMedia, sanitizeReading, unavailableReading, type ReadingLimits, type ReadingMedia, type MediaReading } from '../../../../video/reading-contract.mjs';

export type { ReadingMedia, MediaReading, ClipReading, PhotoReading } from '../../../../video/reading-contract.mjs';
export { sanitizeReading } from '../../../../video/reading-contract.mjs';
export type MediaReader = (request: { media: ReadingMedia[]; limits: ReadingLimits }, signal: AbortSignal) => Promise<unknown>;

// 置き先と鍵はサーバー専用の環境変数。未設定でも会話の準備を止めない。
export const endpointReader: MediaReader = async (request, signal) => {
  const endpoint = process.env.REMORI_READING_URL, token = process.env.REMORI_READING_TOKEN;
  if (!endpoint || !token) throw new Error('reading_not_configured');
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('reading_endpoint_invalid');
  const response = await fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(request), redirect: 'error', signal,
  });
  if (!response.ok || !response.body) throw new Error('reading_failed');
  const chunks: Uint8Array[] = []; let length = 0;
  const reader = response.body.getReader();
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      length += result.value.byteLength;
      if (length > request.limits.maxResponseBytes) throw new Error('reading_response_too_large');
      chunks.push(result.value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
};

export async function readMedia(media: ReadingMedia[], options: { reader?: MediaReader; now?: () => number; limits?: Partial<ReadingLimits> } = {}): Promise<MediaReading> {
  const now = options.now ?? Date.now, started = now(), limits = readingLimits(options.limits);
  const selected = readingMedia(media, limits), controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => { timeout = setTimeout(() => { controller.abort(); reject(new Error('reading_timeout')); }, limits.maxMs); });
    const raw = await Promise.race([(options.reader ?? endpointReader)({ media: selected, limits }, controller.signal), deadline]);
    const result = sanitizeReading(raw, selected, limits);
    if (result.metrics.estimatedUsd > limits.maxUsd) return unavailableReading(selected, { elapsedMs: now() - started });
    return { ...result, metrics: { ...result.metrics, elapsedMs: now() - started } };
  } catch {
    return unavailableReading(selected, { elapsedMs: now() - started });
  } finally { clearTimeout(timeout); controller.abort(); }
}
