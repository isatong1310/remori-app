import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { matchesProof, readProof, TWO_STEP_COOKIE, TWO_STEP_HEADER } from "./auth-proof";
import { authState } from "./auth-state";

// アカウント（Supabase Auth）。パスワード＋メールOTP、またはSNS＋REMORIのパスワード。
// ウェブはサーバー側のAPIでログインし、セッションは cookie に入る。
// アプリはBearerとX-Remori-Auth、WebはHttpOnly cookieに認証と2段階のしるしを持つ。
// DBの読み書きには使わない（DBは clients.ts の service role で行う）。

// ログインの cookie は、本番では https だけで送り（Secure）、ブラウザのスクリプトからは読めなくする（HttpOnly）。
// ウェブの画面は cookie を読まない（ログインはサーバーのAPIで行う）ので HttpOnly にできる（10/18 Codexの見直し⑩）。
export const AUTH_COOKIE_OPTIONS = { path: "/", sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" } as const;

export async function authClient() {
  const store = await cookies();
  return createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        // Server Component の中では cookie を書けない。セッションの更新は proxy.ts が行う。
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {}
      },
    },
  });
}

export type CurrentUser = { id: string; email: string | null };

// Authorization ヘッダーがなければ undefined。あれば Bearer のトークン（形が違えば null）。
async function bearerToken(): Promise<string | null | undefined> {
  const value = (await headers()).get("authorization");
  if (value === null) return undefined;
  return /^Bearer\s+(\S+)$/i.exec(value.trim())?.[1] ?? null;
}

// ログイン中のアカウント。ログインしていなければ null。
// Authorization ヘッダーがあるときは、それだけで決める（cookie には戻らない。形の違うヘッダーはログインしていない扱い）。
// proxy.ts は Bearer 付きのリクエストの Origin を確かめないので、ここで cookie を使わないことが前提になる。
export async function baseIdentity() {
  const token = await bearerToken();
  if (token === null) return null;
  const client =
    token === undefined
      ? await authClient()
      : createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
  // 壊れたトークンでは getClaims が例外を投げるので、ログインしていない扱いにする。
  const data = await client.auth.getClaims(token).then((result) => result.data, () => null);
  if (!data?.claims.sub || typeof data.claims.session_id !== "string") return null;
  return { id: data.claims.sub, sid: data.claims.session_id, email: typeof data.claims.email === "string" ? data.claims.email : null,
    amr: data.claims.amr ?? [], bearer: token !== undefined };
}

// Supabaseの第1段階のJWTだけでは通常APIを通さない。refresh後も同じsession_idに限定する。
export async function currentUser(): Promise<CurrentUser | null> {
  try {
    const identity = await baseIdentity();
    if (!identity) return null;
    const token = identity.bearer ? (await headers()).get(TWO_STEP_HEADER) : (await cookies()).get(TWO_STEP_COOKIE)?.value;
    const proof = readProof(token, "complete");
    if (!proof || proof.uid !== identity.id || proof.sid !== identity.sid) return null;
    const state = await authState(identity.id, identity.sid);
    if (!state.active || !matchesProof(proof, { ...identity, version: state.version })) return null;
    return { id: identity.id, email: state.email };
  } catch { return null; }
}
