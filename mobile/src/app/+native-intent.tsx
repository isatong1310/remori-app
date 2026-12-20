import { classifyTagUrl } from '../lib/tag-url';
import { androidNavigation } from '../lib/android-navigation';
import { isAuthRedirect } from '../lib/auth-redirect';

let scanSequence = 0;
// Universal Linkもアプリ内のタッチと同じ確認画面へ送る。
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  // 同じ底への2回目のタッチも、期限後にもう一度解錠を確かめる。
  const target = classifyTagUrl(path);
  if (target) {
    if (!initial && androidNavigation.ignores(target)) return null;
    return `/?tag=${encodeURIComponent(path)}&scan=${++scanSequence}`;
  }
  if (path === '/' || path === 'remori://' || path === 'remori:///') return '/';
  // Googleのログインから戻るアドレス。ログインはブラウザの側で終えるので、画面は今のまま（Androidで「おかしなリンク」と出さない）
  if (isAuthRedirect(path)) return !initial && androidNavigation.authenticating ? null : '/';
  return '/?invalid=1';
}
