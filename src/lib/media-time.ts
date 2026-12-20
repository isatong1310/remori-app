// 写真・動画の撮った日時を、ブラウザの中で読む（撮った順に並べるため。社長 10/15「時系列順に並べさせる方がいい」）。
// 写真は EXIF（CollectStep）、動画は MP4/MOV の mvhd（作成日時）。どちらも無いときは、ファイルの更新日時が旅の期間なら使う。

const MAC_EPOCH_OFFSET = 2_082_844_800; // 1904-01-01 から 1970-01-01 までの秒
const MAX_MOOV_BYTES = 8 * 1024 * 1024;

async function bytes(file: Blob, start: number, length: number): Promise<DataView> {
  return new DataView(await file.slice(start, start + length).arrayBuffer());
}

const typeAt = (view: DataView, at: number) =>
  String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));

// ファイルの一番外側の箱をたどって moov を探し、その中の mvhd の作成日時を返す。
export async function videoCreatedAt(file: Blob): Promise<Date | null> {
  try {
    let offset = 0;
    while (offset + 8 <= file.size) {
      const head = await bytes(file, offset, 16);
      let size = head.getUint32(0);
      const type = typeAt(head, 4);
      let headerSize = 8;
      if (size === 1) {
        size = Number(head.getBigUint64(8));
        headerSize = 16;
      } else if (size === 0) {
        size = file.size - offset;
      }
      if (size < headerSize) return null;
      if (type === "moov") {
        if (size > MAX_MOOV_BYTES) return null;
        const moov = await bytes(file, offset + headerSize, size - headerSize);
        let at = 0;
        while (at + 8 <= moov.byteLength) {
          const boxSize = moov.getUint32(at);
          if (boxSize < 8) return null;
          if (typeAt(moov, at + 4) === "mvhd") {
            const version = moov.getUint8(at + 8);
            const seconds = version === 1 ? Number(moov.getBigUint64(at + 12)) : moov.getUint32(at + 12);
            if (!seconds) return null;
            const date = new Date((seconds - MAC_EPOCH_OFFSET) * 1000);
            return Number.isNaN(date.getTime()) ? null : date;
          }
          at += boxSize;
        }
        return null;
      }
      offset += size;
    }
    return null;
  } catch {
    return null;
  }
}

// 旅の期間（前後1日の余裕つき・日本時間）に入っている日時だけを信じる。書き出し直した日時などを、撮った日時とまちがえない。
export function withinTrip(date: Date | null, startDate: string | null, endDate: string | null): boolean {
  if (!date || !startDate) return false;
  const from = Date.parse(`${startDate}T00:00:00+09:00`) - 86_400_000;
  const to = Date.parse(`${endDate ?? startDate}T23:59:59+09:00`) + 86_400_000;
  const t = date.getTime();
  return t >= from && t <= to;
}

// 撮った日時の候補（読めた順）から、旅の期間に入る最初のものを選ぶ。どれも入らなければ、確かな手がかりがある最初のもの（EXIF・動画の作成日時）。
export function pickTakenAt(candidates: { date: Date | null; trusted: boolean }[], startDate: string | null, endDate: string | null): string | null {
  const inTrip = candidates.find((c) => withinTrip(c.date, startDate, endDate));
  if (inTrip?.date) return inTrip.date.toISOString();
  const trusted = candidates.find((c) => c.trusted && c.date);
  return trusted?.date ? trusted.date.toISOString() : null;
}
