import type { MediaReading, ReadingMedia } from "../../../../video/reading-contract.mjs";
import { addMaterial, storedMediaReading, type MaterialBook, type MaterialItem } from "./material-book";

// 同じ区間でも読み直した言葉が変われば別項目。以前の訂正を別の読み取りに適用しない。
const fingerprint = (text: string) => {
  let value = 2166136261;
  for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return (value >>> 0).toString(16);
};
const relation = /兄弟|姉妹|親子|恋人|夫婦|カップル|父親|母親|お父さん|お母さん|彼氏|彼女|家族|友達|友人/u;

export function addReading(book: MaterialBook, input: MediaReading, media?: readonly Pick<ReadingMedia, "id" | "kind">[]): MaterialBook {
  const valid = storedMediaReading(input);
  if (!valid) return book;
  // 読み取りのIDは実物のmedia.id。画面の並び番号に変換しない。
  const allowed = media ? new Map(media.map((m) => [m.id, m.kind])) : null;
  const clips = Object.fromEntries(Object.entries(valid.clips).filter(([id]) => !allowed || allowed.get(id) === "video"));
  const photos = Object.fromEntries(Object.entries(valid.photos).filter(([id]) => !allowed || allowed.get(id) === "photo"));
  const readIds = new Set([...Object.keys(clips), ...Object.keys(photos)]);
  const unread = [...new Set([
    ...valid.unread.filter((id) => !allowed || allowed.has(id)),
    ...(allowed ? [...allowed.keys()].filter((id) => !readIds.has(id)) : []),
  ])];
  const reading: MediaReading = {
    ...valid, clips, photos, unread,
    status: !readIds.size ? "unavailable" : unread.length ? "partial" : "ready",
  };
  // 再準備で消えた読み取りも原文は残し、現在の根拠からだけ外す。
  let result: MaterialBook = { ...book, reading, items: book.items.map((item) => item.source === "reading" ? { ...item, retired: true } : item) };
  const append = (item: MaterialItem) => {
    const original = book.items.find((previous) => previous.id === item.id && previous.source === "reading");
    if (original) {
      result = { ...result, items: result.items.map((previous) => previous.id === item.id ? { ...item, ...(original.supersededBy ? { supersededBy: original.supersededBy } : {}) } : previous) };
    } else result = addMaterial(result, item);
  };
  for (const [mediaId, clip] of Object.entries(clips)) {
    if (clip.summary) append({ id: `read:${mediaId}:summary:${fingerprint(clip.summary)}`, kind: "scene", source: "reading", sure: clip.sure && !relation.test(clip.summary), text: clip.summary, mediaId, uses: { video: ["scene"], self: [] } });
    if (clip.label) append({ id: `read:${mediaId}:label:${fingerprint(clip.label)}`, kind: "scene", source: "reading", sure: clip.sure && !relation.test(clip.label), text: clip.label, mediaId, uses: { video: ["scene"], self: [] } });
    for (const moment of clip.moments) {
      const peak = !!clip.best && moment.from < clip.best.to && moment.to > clip.best.from && moment.energy >= 4;
      append({ id: `read:${mediaId}:moment:${moment.from}:${moment.to}:${fingerprint(moment.what)}`, kind: "scene", source: "reading", sure: moment.sure && !relation.test(moment.what), text: moment.what, mediaId, from: moment.from, to: moment.to, uses: { video: peak ? ["scene", "peak"] : ["scene"], self: [] } });
    }
    for (const speech of clip.speech) {
      append({ id: `read:${mediaId}:speech:${speech.from}:${speech.to}:${fingerprint(speech.text)}`, kind: "sound", source: "reading", sure: speech.sure, text: speech.text, mediaId, from: speech.from, to: speech.to, uses: { video: ["sound"], self: [] } });
    }
  }
  for (const [mediaId, photo] of Object.entries(photos)) {
    if (photo.what) append({ id: `read:${mediaId}:photo:${fingerprint(photo.what)}`, kind: "scene", source: "reading", sure: photo.sure && !relation.test(photo.what), text: photo.what, mediaId, uses: { video: ["scene"], self: [] } });
    if (photo.label) append({ id: `read:${mediaId}:label:${fingerprint(photo.label)}`, kind: "scene", source: "reading", sure: photo.sure && !relation.test(photo.label), text: photo.label, mediaId, uses: { video: ["scene"], self: [] } });
    if (photo.detail?.what) append({ id: `read:${mediaId}:detail:${fingerprint(photo.detail.what)}`, kind: "scene", source: "reading", sure: photo.sure && !relation.test(photo.detail.what), text: photo.detail.what, mediaId, uses: { video: ["scene"], self: [] } });
  }
  return result;
}
