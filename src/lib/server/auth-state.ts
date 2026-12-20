import "server-only";
import { createHmac } from "node:crypto";
import { supabase } from "./clients";

export class LoginError extends Error { constructor(message: string, readonly status = 400) { super(message); } }
export type AuthState = { ready: boolean; active: boolean; email: string | null; version: string | null; hasAssets: boolean };
export async function authState(uid: string, sid: string): Promise<AuthState> {
  const { data, error } = await supabase.rpc("remori_auth_state", { p_uid: uid, p_sid: sid });
  if (error || !data?.ready) throw new LoginError("ログインの準備中だよ。少ししてから、もう一度試してね。", 503);
  return data as AuthState;
}
export async function authReady() {
  const { data, error } = await supabase.rpc("remori_auth_ready");
  if (error || data !== true) throw new LoginError("ログインの準備中だよ。少ししてから、もう一度試してね。", 503);
}
// メールそのものを試行記録に残さない。DBで数えるため、並列・別サーバーでも回数を共有する。
export async function authLimit(subject: string, limit = 5, seconds = 900) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new LoginError("ログインの準備中だよ。", 503);
  const hash = createHmac("sha256", key).update(`auth-rate:${subject}`).digest("hex");
  const { data, error } = await supabase.rpc("remori_auth_limit", { p_key: hash, p_limit: limit, p_seconds: seconds });
  if (error) throw new LoginError("いまは確かめられなかったよ。少ししてから試してね。", 503);
  if (data !== true) throw new LoginError("何度か試したので、少し待ってからもう一度試してね。", 429);
}
export async function consumeProof(nonce: string, expires: number) {
  const { data, error } = await supabase.rpc("remori_auth_consume", { p_nonce: nonce, p_expires: new Date(expires * 1000).toISOString() });
  if (error) throw new LoginError("いまは確かめられなかったよ。", 503);
  if (data !== true) throw new LoginError("確認の期限が切れたよ。最初からログインしてね。", 403);
}
export async function ownsTag(uid: string, tag?: { kind: "page" | "remori"; id: string }) {
  if (!tag || !/^[a-zA-Z0-9_-]{1,128}$/.test(tag.id)) return false;
  if (tag.kind === "remori") {
    const { data, error } = await supabase.from("remoris").select("owner_id").eq("id", tag.id).maybeSingle();
    if (error) throw new LoginError("いまは持ち主を確かめられなかったよ。", 503);
    return data?.owner_id === uid;
  }
  const { data, error } = await supabase.from("pages").select("books!inner(owner_id)").eq("id", tag.id).maybeSingle();
  if (error) throw new LoginError("いまは持ち主を確かめられなかったよ。", 503);
  return (data?.books as unknown as { owner_id: string } | null)?.owner_id === uid;
}
