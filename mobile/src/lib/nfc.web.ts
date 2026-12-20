import type { TagTarget } from './tag-url';
export const touchGuide = 'REMORIの底にタッチしてね。';
export async function scanTag(_signal: AbortSignal, _alertMessage?: string): Promise<TagTarget | null> {
  throw new Error('タッチして開くには、iPhoneのREMORIアプリを使ってね。');
}
