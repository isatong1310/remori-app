import app from '../../app.json';

export const accountLinks = [
  { label: '個人情報の扱い', url: 'https://remori.jp/privacy' },
  { label: 'お問い合わせ', url: 'mailto:remori.official@gmail.com' },
] as const;

export function accountVersionLabel(expoConfig: { version?: string } | null | undefined) {
  // 設定が取得できない環境でも、同梱したアプリの版を使う。
  return `アプリのバージョン ${expoConfig?.version || app.expo.version}`;
}

export async function openAccountLink(link: typeof accountLinks[number], openURL: (url: string) => Promise<unknown>) {
  try {
    await openURL(link.url);
  } catch {
    // OSのエラー文をそのまま出さず、既存の失敗時の言葉に合わせる。
    throw new Error('うまくいかなかったみたい。もう一度、試してみよう。');
  }
}
