// Googleのログインから戻るアドレスと、そこからログインを終える番号（code）を取り出す（ネイティブの部品を使わないので、テストから直接読む）
export const AUTH_REDIRECT = 'remori://auth/callback';

export function isAuthRedirect(url: string): boolean {
  return url === AUTH_REDIRECT || url.startsWith(`${AUTH_REDIRECT}?`) || url.startsWith(`${AUTH_REDIRECT}#`);
}

export function codeFromRedirect(url: string): string | null {
  if (!url.startsWith(`${AUTH_REDIRECT}?`) && !url.startsWith(`${AUTH_REDIRECT}#`)) return null;
  const query = url.slice(AUTH_REDIRECT.length).replace(/^[?#]/, '');
  for (const part of query.split(/[&#]/)) {
    const [key, value] = part.split('=');
    if (key === 'code' && value) {
      try { return decodeURIComponent(value); } catch { return null; }
    }
  }
  return null;
}
