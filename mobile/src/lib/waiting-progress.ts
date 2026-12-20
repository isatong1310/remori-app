export type UploadProgress = { current: number; total: number; kind: 'photo' | 'video'; ratio: number; confirming: boolean };
export type VideoProgress = { status: string; progress?: number | null; startedAt?: string | null };

// 時計だけで割合を増やさない。再取得して届いた実測値に合わせて目安を出す。
export function videoProgress(value: VideoProgress | null | undefined, now = Date.now()) {
  const raw = value?.progress;
  const ratio = typeof raw === 'number' && Number.isFinite(raw) ? Math.min(.99, Math.max(0, raw)) : null;
  if (value?.status === 'done') return { ratio: 1, remaining: null };
  const elapsed = value?.startedAt ? (now - Date.parse(value.startedAt)) / 1000 : NaN;
  const seconds = ratio && ratio >= .05 && ratio < .99 && elapsed >= 10 ? elapsed * (1 - ratio) / ratio : null;
  return { ratio, remaining: seconds === null || !Number.isFinite(seconds) ? null : Math.max(1, Math.ceil(seconds / 60)) };
}
