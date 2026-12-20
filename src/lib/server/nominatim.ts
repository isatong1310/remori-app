import "server-only";
import { acquireLock, releaseLock } from "./locks";

// 地名の検索・逆引き（OpenStreetMap の Nominatim）を、アプリ全体で1秒に1回までにする（利用規約・10/18 Codexの見直し⑭）。
// 関数がいくつ動いていても同じ鍵（locks.ts）で順番に呼び、呼んでから1.1秒たつまで鍵を持つ。待っても空かなければ断る。
// 同じ問い合わせは、この関数の中で1時間覚えておく。利用者が増えたら有料のジオコーディングAPIに切り替える。
const USER_AGENT = "REMORI/0.1 (travel memory app; https://github.com/isatong1310/memoreat)";
const SPACING_MS = 1100;
const WAIT_MS = 8000;
const CACHE_MS = 60 * 60 * 1000;
const cache = new Map<string, { at: number; body: unknown }>();

export async function nominatim(url: URL): Promise<unknown | null> {
  const key = url.toString();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.body;

  const until = Date.now() + WAIT_MS;
  let token: string | null = null;
  while (!(token = await acquireLock("nominatim", 15_000))) {
    if (Date.now() > until) return null;
    await new Promise((resolve) => setTimeout(resolve, 250 + Math.random() * 250));
  }
  const started = Date.now();
  try {
    const response = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(6000) });
    if (!response.ok) return null;
    const body = await response.json();
    if (cache.size > 500) cache.clear();
    cache.set(key, { at: Date.now(), body });
    return body;
  } catch {
    return null;
  } finally {
    const rest = SPACING_MS - (Date.now() - started);
    if (rest > 0) await new Promise((resolve) => setTimeout(resolve, rest));
    await releaseLock("nominatim", token);
  }
}
