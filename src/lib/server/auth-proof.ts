import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const TWO_STEP_COOKIE = "remori_two_step";
export const TWO_STEP_HEADER = "x-remori-auth";
export const TWO_STEP_SECONDS = 30 * 24 * 60 * 60;
export type Proof = { purpose: "complete" | "email"; uid: string; sid: string; version: string; email?: string; exp: number; nonce: string };
function mac(value: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Auth signing key unavailable");
  return createHmac("sha256", key).update(`remori-two-step-v1:${value}`).digest("base64url");
}
export function issueProof(value: Omit<Proof, "nonce" | "exp">, seconds: number, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ ...value, nonce: randomUUID(), exp: Math.floor(now / 1000) + seconds })).toString("base64url");
  return `${payload}.${mac(payload)}`;
}
export function readProof(token: string | undefined | null, purpose: Proof["purpose"], now = Date.now()): Proof | null {
  if (!token || token.length > 2048) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  try {
    const expected = Buffer.from(mac(parts[0])), actual = Buffer.from(parts[1]);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    const value: Proof = JSON.parse(Buffer.from(parts[0], "base64url").toString());
    if (value.purpose !== purpose || !value.uid || !value.sid || !value.version || !value.nonce || !Number.isSafeInteger(value.exp) || value.exp <= now / 1000) return null;
    return value;
  } catch { return null; }
}
export function matchesProof(proof: Proof | null, identity: { id: string; sid: string; version: string | null }) {
  return !!proof && proof.uid === identity.id && proof.sid === identity.sid && proof.version === identity.version;
}
// 目次用IDはタグIDとは別物。登録・写真選びには使えるが、振り返りの中身にはタッチの証明が要る。
export function indexPageId(userId: string, pageId: string) { return `index_${mac(`index:${userId}:${pageId}`)}`; }

export function passwordIssue(password: string, email: string): string | null {
  if ([...password].length < 8) return "パスワードは8文字以上にしてね。";
  if (password.length > 128) return "パスワードは128文字以内にしてね。";
  const lower = password.toLowerCase(), simple = lower.replace(/[^a-z0-9]/g, "");
  const common = /^(password|passw0rd|qwerty|qwertyuiop|asdfgh|asdfghjk|zxcvbn|letmein|welcome|iloveyou|admin|remori|changeme|monkey|dragon|sunshine|football|abc123|abcdef|trustno1)[0-9!@#$%]*$/i;
  const local = email.split("@")[0].toLowerCase();
  if ((simple && /^\d+$/.test(simple)) || /^(.)\1+$/u.test(password) || common.test(lower.trim()) || ["12345678", "87654321", "abcdefgh", "qwerty12"].includes(simple) || (local.length >= 4 && simple === local.replace(/[^a-z0-9]/g, ""))) return "よく使われる言葉や数字だけを避けて、別のパスワードにしてね。";
  return null;
}
