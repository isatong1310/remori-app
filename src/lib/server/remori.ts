import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { supabase } from "./clients";
import { currentUser } from "./auth";
import { ensureOwner } from "./owners";

// REMORI本体（底のキノコのフタのNFC、URLは /r/{remoriId}）。
// 役割分担（2026-10-14 社長）：本のページ＝その旅、REMORI本体＝全体の統括とその人の分析（今のホームの役目）。
// ホームの中身（本棚・行った場所・ぼくが覚えていること）は、REMORIにタッチしたときだけ開く。
// REMORIは、ログインして最初に「このREMORIを、自分のものに」を押した人のものになる（本と同じ・コードなし）。
// 持ち主がタッチすると、短い時間だけ有効なしるし（Cookie）を置いてホームへ送る。ホームはそのしるしを確かめる。

export type RemoriRow = { id: string; owner_id: string | null };

export type RemoriAccess =
  | { state: "missing" }
  | { state: "signedOut" }
  | { state: "unlinked"; remori: RemoriRow; userId: string; email: string | null }
  | { state: "otherOwner" }
  | { state: "owner"; remori: RemoriRow; ownerId: string };

export async function remoriAccess(remoriId: string): Promise<RemoriAccess> {
  const user = await currentUser();
  if (!user) return { state: "signedOut" };
  const { data, error } = await supabase.from("remoris").select("id, owner_id").eq("id", remoriId).maybeSingle();
  if (error) throw error;
  if (!data) return { state: "missing" };
  if (!data.owner_id) return { state: "unlinked", remori: data, userId: user.id, email: user.email };
  if (data.owner_id !== user.id) return { state: "otherOwner" };
  return { state: "owner", remori: data, ownerId: user.id };
}

// まだ誰のものでもないREMORIだけを更新する（同時に2人が押しても、先に書けた1人だけが持ち主になる）。
export async function linkRemori(remoriId: string, userId: string): Promise<boolean> {
  await ensureOwner(userId);
  const { data, error } = await supabase
    .from("remoris")
    .update({ owner_id: userId, linked_at: new Date().toISOString() })
    .eq("id", remoriId)
    .is("owner_id", null)
    .select("id");
  if (error) throw error;
  return data.length > 0;
}

// --- REMORIから開いたしるし（ウェブは Cookie、iPhoneアプリはヘッダー） ---
// 値は「remoriId.期限（ミリ秒）.署名」。署名はアカウントのIDも含めて作るので、ほかのアカウントでは使えない。
// 鍵はサーバーだけが持つ service role key から作る（新しい環境変数を増やさない）。
// アプリは底をスキャンしたら POST /api/r/{remoriId}/open でしるしを受け取り、ホームのAPIに X-Remori-Open で付ける。
export const REMORI_OPEN_COOKIE = "remori_open";
export const REMORI_OPEN_HEADER = "x-remori-open";
export const REMORI_OPEN_MINUTES = 30;

function sign(remoriId: string, expires: number, userId: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("REMORI signing key unavailable");
  return createHmac("sha256", `remori-open:${key}`)
    .update(`${remoriId}.${expires}.${userId}`)
    .digest("base64url");
}

export function remoriOpenToken(remoriId: string, userId: string) {
  return remoriOpenGrant(remoriId, userId).token;
}

export function remoriOpenGrant(remoriId: string, userId: string) {
  const expires = Date.now() + REMORI_OPEN_MINUTES * 60 * 1000;
  return { token: `${remoriId}.${expires}.${sign(remoriId, expires, userId)}`, expiresAt: new Date(expires).toISOString() };
}

function verifyOpenToken(token: string, userId: string) {
  if (token.length > 1024 || token.split(".").length !== 3) return false;
  const [remoriId, expiresText, signature] = token.split(".");
  const expires = Number(expiresText);
  if (!remoriId || !signature || !Number.isSafeInteger(expires) || expires <= Date.now()) return false;
  const expected = Buffer.from(sign(remoriId, expires, userId));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// ホームを開いてよいか：ログイン中の持ち主が、少し前に自分のREMORIにタッチしたか。
export async function openedFromRemori(): Promise<boolean> {
  return (await remoriOpenSeconds()) > 0;
}

// 再生URLも、タッチの残り時間を越えて有効にしない。
export async function remoriOpenSeconds(): Promise<number> {
  const user = await currentUser();
  if (!user) return 0;
  const token = (await headers()).get(REMORI_OPEN_HEADER) ?? (await cookies()).get(REMORI_OPEN_COOKIE)?.value;
  if (!token || !verifyOpenToken(token, user.id)) return 0;
  const [remoriId, expires] = token.split(".");
  const owned = await supabase.from("remoris").select("id").eq("id", remoriId).eq("owner_id", user.id).maybeSingle();
  if (owned.error) throw owned.error;
  return owned.data ? Math.max(0, Math.floor((Number(expires) - Date.now()) / 1000)) : 0;
}
