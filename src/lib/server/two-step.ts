import "server-only";
import { randomUUID } from "node:crypto";
import { createClient, type Session } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { z } from "zod";
import { authClient, AUTH_COOKIE_OPTIONS, baseIdentity, currentUser } from "./auth";
import { supabase } from "./clients";
import { authLimit, authReady, authState, consumeProof, LoginError, ownsTag } from "./auth-state";
import { issueProof, passwordIssue, readProof, TWO_STEP_COOKIE, TWO_STEP_SECONDS } from "./auth-proof";

const freshClient = () => createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const email = z.email().max(254).transform(value => value.trim().toLowerCase());
const mode = z.enum(["login", "setup", "recover"]);
const tag = z.object({ kind: z.enum(["page", "remori"]), id: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/) });
const startSchema = z.object({ email, password: z.string().max(128).optional(), mode });
const verifySchema = z.object({ email, code: z.string().regex(/^\d{6}$/), mode, challenge: z.string().max(2048).optional() });
const passwordSchema = z.object({ password: z.string().min(1).max(128), mode, tag: tag.optional() });
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
async function input<T extends z.ZodType>(request: Request, schema: T) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") throw new LoginError("入力を確かめてね。");
  const raw = await request.text();
  if (raw.length > 8192) throw new LoginError("入力を確かめてね。");
  const parsed = schema.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new LoginError("入力を確かめてね。");
  return parsed.data as z.infer<T>;
}
export async function loginRoute(action: () => Promise<Response>) {
  try { return await action(); }
  catch (error) { return json({ error: error instanceof LoginError ? error.message : "いまは確かめられなかったよ。もう一度試してね。" }, error instanceof LoginError ? error.status : 503); }
}
async function sessionIdentity(session: Session) {
  const { data, error } = await freshClient().auth.getClaims(session.access_token);
  if (error || !data?.claims.sub || typeof data.claims.session_id !== "string") throw new LoginError("もう一度ログインしてね。", 401);
  return { id: data.claims.sub, sid: data.claims.session_id };
}
function freshSecondFactor(amr: NonNullable<Awaited<ReturnType<typeof baseIdentity>>>["amr"]) {
  return amr.some(item => typeof item === "object" && ["otp", "oauth"].includes(item.method) && typeof item.timestamp === "number" && item.timestamp <= Date.now() / 1000 + 30 && item.timestamp > Date.now() / 1000 - 600);
}
async function pendingIdentity() {
  const identity = await baseIdentity();
  if (!identity) throw new LoginError("もう一度ログインしてね。", 401);
  const state = await authState(identity.id, identity.sid);
  if (!state.active || !state.email) throw new LoginError("もう一度ログインしてね。", 401);
  // パスワードだけ／古いOTP／古いSNSセッションは第2段階の代わりに使えない。
  if (!freshSecondFactor(identity.amr)) throw new LoginError("確認の期限が切れたよ。メールかGoogle・Appleから、もう一度ログインしてね。", 401);
  return { ...identity, ...state, email: state.email };
}
async function deliver(request: Request, session: Session, stage: "complete" | "setup" | "password", version?: string, requiresTag = false) {
  const identity = await sessionIdentity(session);
  const proof = stage === "complete" && version ? issueProof({ purpose: "complete", uid: identity.id, sid: identity.sid, version }, TWO_STEP_SECONDS) : null;
  // Nativeの公開ログインAPIはBearer mobileを付ける。cookieへのフォールバックはしない。
  if (request.headers.has("authorization")) return json({ stage, requiresTag, email: session.user.email, session: { access_token: session.access_token, refresh_token: session.refresh_token }, proof });
  const client = await authClient();
  const { error } = await client.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
  if (error) throw new LoginError("もう一度ログインしてね。", 401);
  const store = await cookies();
  if (proof) store.set(TWO_STEP_COOKIE, proof, { ...AUTH_COOKIE_OPTIONS, maxAge: TWO_STEP_SECONDS });
  else store.delete(TWO_STEP_COOKIE);
  return json({ stage, requiresTag, email: session.user.email });
}
export async function startEmail(request: Request) {
  const data = await input(request, startSchema);
  await authReady();
  await authLimit(`email:${data.email}`);
  await authLimit(`send:${data.email}`, 1, 60);
  const client = freshClient();
  let challenge: string | undefined;
  if (data.mode === "login") {
    if (!data.password) throw new LoginError("メールとパスワードを確かめてね。", 403);
    const signed = await client.auth.signInWithPassword({ email: data.email, password: data.password });
    if (signed.error || !signed.data.session) throw new LoginError("メールとパスワードを確かめてね。", 403);
    try {
      const identity = await sessionIdentity(signed.data.session), state = await authState(identity.id, identity.sid);
      if (!state.active || !state.version) throw new LoginError("「はじめて・パスワードを決める」から進んでね。", 403);
      challenge = issueProof({ purpose: "email", uid: identity.id, sid: identity.sid, version: state.version, email: data.email }, 600);
    } finally { await client.auth.signOut({ scope: "local" }); }
  }
  const { error } = await freshClient().auth.signInWithOtp({ email: data.email, options: { shouldCreateUser: data.mode === "setup" } });
  if (error) throw new LoginError("メールを送れなかったよ。少ししてから試してね。", error.status === 429 ? 429 : 400);
  return json({ challenge, sent: true });
}
export async function verifyEmail(request: Request) {
  const data = await input(request, verifySchema);
  await authReady(); await authLimit(`code:${data.email}`);
  const proof = data.mode === "login" ? readProof(data.challenge, "email") : null;
  if (data.mode === "login" && (!proof || proof.email !== data.email)) throw new LoginError("最初からログインしてね。", 403);
  const { data: signed, error } = await freshClient().auth.verifyOtp({ email: data.email, token: data.code, type: "email" });
  if (error || !signed.session) throw new LoginError("数字が違うか、時間がたったみたい。いちばん新しいメールを見てね。", 403);
  const identity = await sessionIdentity(signed.session), state = await authState(identity.id, identity.sid);
  if (!state.active || state.email?.toLowerCase() !== data.email) throw new LoginError("もう一度ログインしてね。", 403);
  if (proof) {
    if (proof.uid !== identity.id || proof.version !== state.version) throw new LoginError("最初からログインしてね。", 403);
    await consumeProof(proof.nonce, proof.exp);
    return deliver(request, signed.session, "complete", state.version!);
  }
  return deliver(request, signed.session, state.version ? "password" : "setup", undefined, state.hasAssets);
}
export async function finishPassword(request: Request) {
  const data = await input(request, passwordSchema), identity = await pendingIdentity();
  await authLimit(`password:${identity.id}`);
  const client = freshClient();
  let version = identity.version;
  if (data.mode === "login") {
    if (!version) throw new LoginError("先にパスワードを決めてね。");
  } else {
    if (data.mode === "setup" && version) throw new LoginError("パスワードは決まっているよ。忘れたときの手順から進んでね。", 403);
    const issue = passwordIssue(data.password, identity.email);
    if (issue) throw new LoginError(issue);
    if ((data.mode === "recover" || identity.hasAssets) && !(await ownsTag(identity.id, data.tag))) throw new LoginError("自分のREMORIの底に、スマホをかざしてね。", 403);
    // 同じ確認からの変更を使い切る。DBで排他し、失敗時もメール/SNSを確認し直す。
    await consumeProof(identity.sid, Math.floor(Date.now() / 1000) + 600);
    version = randomUUID();
    // 遅延制約トリガーが同じトランザクション内のapp_metadata変更を確認する。
    const { error } = await supabase.auth.admin.updateUserById(identity.id, { password: data.password, app_metadata: { remori_password_version: version, remori_previous_password_version: identity.version ?? "none" } });
    if (error) throw new LoginError("パスワードを変えられなかったよ。メールかGoogle・Appleから、もう一度確かめてね。", 503);
  }
  const { data: signed, error } = await client.auth.signInWithPassword({ email: identity.email, password: data.password });
  if (error || !signed.session || signed.user.id !== identity.id) throw new LoginError("パスワードを確かめてね。", 403);
  const next = await sessionIdentity(signed.session), state = await authState(next.id, next.sid);
  if (!state.active || state.version !== version) throw new LoginError("もう一度ログインしてね。", 403);
  return deliver(request, signed.session, "complete", version!);
}
export async function loginStatus() {
  const identity = await baseIdentity();
  if (!identity) return json({ stage: "signedOut" });
  const state = await authState(identity.id, identity.sid);
  if (!state.active) return json({ stage: "signedOut" });
  const complete = await currentUser();
  if (!complete && !freshSecondFactor(identity.amr)) return json({ stage: "signedOut" });
  return json({ stage: complete ? "complete" : state.version ? "password" : "setup", email: state.email, requiresTag: state.hasAssets });
}
