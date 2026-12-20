// ウェブ src/lib/media-time.ts の日時の優先順と日本時間の範囲を維持する。
export function withinTrip(date: Date | null, startDate: string | null, endDate: string | null) {
  if (!date || !startDate || !Number.isFinite(date.getTime())) return false;
  return date.getTime() >= Date.parse(`${startDate}T00:00:00+09:00`) - 86400000 && date.getTime() <= Date.parse(`${endDate ?? startDate}T23:59:59+09:00`) + 86400000;
}
export function pickTakenAt(candidates: { date: Date | null; trusted: boolean }[], start: string | null, end: string | null) {
  const valid = candidates.filter((c) => c.date && Number.isFinite(c.date.getTime()));
  return (valid.find((c) => withinTrip(c.date, start, end)) ?? valid.find((c) => c.trusted))?.date?.toISOString() ?? null;
}
export function exifDate(exif?: Record<string, unknown> | null): Date | null {
  for (const key of ['DateTimeOriginal', 'DateTimeDigitized', 'CreateDate']) {
    const value = exif?.[key];
    if (typeof value !== 'string') continue;
    const iso = value.replace(/^(\d{4}):(\d{2}):(\d{2}) /, '$1-$2-$3T');
    const offset = exif?.[key === 'DateTimeOriginal' ? 'OffsetTimeOriginal' : 'OffsetTimeDigitized'];
    const date = new Date(iso + (typeof offset === 'string' && /^[+-]\d{2}:\d{2}$/.test(offset) && !/[Z+-]\d*:?\d*$/.test(iso.slice(10)) ? offset : ''));
    if (Number.isFinite(date.getTime())) return date;
  }
  return null;
}
const boxType = (v: DataView, at: number) => String.fromCharCode(...Array.from({length:4},(_,i) => v.getUint8(at+i)));
// File.sliceは端末で全動画を読み込むので、FileHandleから必要な箱だけを読む。
export async function videoCreatedAt(size: number, read: (offset: number, length: number) => Promise<DataView>): Promise<Date | null> {
  try {
    let offset = 0;
    while (offset + 8 <= size) {
      const head = await read(offset, Math.min(16, size - offset));
      let length = head.getUint32(0), header = 8;
      if (length === 1) { length = Number(head.getBigUint64(8)); header = 16; }
      if (length === 0) length = size - offset;
      if (!Number.isSafeInteger(length) || length < header || offset + length > size) return null;
      if (boxType(head, 4) === 'moov') {
        if (length > 8 * 1024 * 1024) return null;
        const moov = await read(offset + header, length - header);
        let at = 0;
        while (at + 8 <= moov.byteLength) {
          const boxSize = moov.getUint32(at);
          if (boxSize < 8 || at + boxSize > moov.byteLength) return null;
          if (boxType(moov, at + 4) === 'mvhd') {
            const version = moov.getUint8(at + 8);
            if (version !== 0 && version !== 1) return null;
            const seconds = version === 1 ? Number(moov.getBigUint64(at + 12)) : moov.getUint32(at + 12);
            const date = new Date((seconds - 2082844800) * 1000);
            return seconds && Number.isFinite(date.getTime()) ? date : null;
          }
          at += boxSize;
        }
        return null;
      }
      offset += length;
    }
  } catch { /* 日時を読めなくても、本人が順番を直せる。 */ }
  return null;
}
