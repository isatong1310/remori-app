export type TagTarget = { kind: 'page' | 'remori'; id: string };

// URLの正規化で別の入力を通さない。クエリ・fragment・userinfo・portも受け付けない。
export function classifyTagUrl(value: string): TagTarget | null {
  const match = /^https:\/\/remori\.jp\/(p|r)\/([a-zA-Z0-9_-]{1,128})$/.exec(value);
  return match ? { kind: match[1] === 'p' ? 'page' : 'remori', id: match[2] } : null;
}

// アプリの中でシールを読んだときだけ、前のアドレスで書いたシールも受け付ける（10/22 社長「スキャンしても何も進まない」）。
// 社長の本は10/3に https://memoreat.vercel.app/p/… で書いた（サイトを remori.jp に移す前）。www・http で書いたシールも同じ本・REMORIとして読む。
// 外からアプリを開くリンク（+native-intent）は、これまでどおり https://remori.jp だけ（classifyTagUrl）
const LEGACY = /^https?:\/\/(?:www\.)?(?:remori\.jp|memoreat\.vercel\.app)\/(p|r)\/([a-zA-Z0-9_-]{1,128})$/;
export function classifyScannedUrl(value: string): TagTarget | null {
  const match = classifyTagUrl(value) ?? LEGACY.exec(value);
  if (!match) return null;
  if (!Array.isArray(match)) return match;
  return { kind: match[1] === 'p' ? 'page' : 'remori', id: match[2] };
}

// NDEFのURIの頭の決まり（1: http://www. 2: https://www. 3: http:// 4: https://）
const URI_PREFIX: Record<number, string> = { 0: '', 1: 'http://www.', 2: 'https://www.', 3: 'http://', 4: 'https://' };

type RecordLike = { tnf: number; type: number[] | string; payload: number[] };
function ascii(bytes: number[]) {
  return bytes.length <= 256 && bytes.every((b) => Number.isInteger(b) && b >= 32 && b < 127) ? String.fromCharCode(...bytes) : null;
}
export function readNdefTarget(records: readonly RecordLike[]): TagTarget | null {
  const urls: (string | null)[] = [];
  for (const record of records) {
    const type = typeof record.type === 'string' ? record.type : ascii(record.type);
    if (record.tnf === 1 && type === 'U') {
      const [prefix, ...bytes] = record.payload;
      const suffix = bytes.length <= 256 ? ascii(bytes) : null;
      urls.push(suffix === null || !(prefix in URI_PREFIX) ? null : `${URI_PREFIX[prefix]}${suffix}`);
    } else if (record.tnf === 3) {
      urls.push(type);
    }
  }
  // 複数URLを入れた曖昧なタグで、意図しない本を選ばない。
  return urls.length === 1 && urls[0] ? classifyScannedUrl(urls[0]) : null;
}
