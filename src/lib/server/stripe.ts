import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Stripeとのやりとり（docs/reservation.md）。部品を増やさないよう、StripeのAPI（https://docs.stripe.com/api）を fetch で直接呼ぶ。
// 鍵は STRIPE_SECRET_KEY（テスト用は sk_test_、本番は sk_live_）と STRIPE_WEBHOOK_SECRET（whsec_）。本番はGitHub SecretsからAWSに渡す。

const API = "https://api.stripe.com/v1";
// 決済APIの版を固定し、アカウント側の更新でリクエストの形が変わらないようにする。
// この版から payment_method_types は受け付けない。カード限定は allowed_payment_method_types で指定する。
const API_VERSION = "2026-09-30.endive";

// Stripeの形式（a[b][0][c]=値）に平らにする。
export function formEncode(value: unknown, prefix = "", out = new URLSearchParams()) {
  if (value === undefined || value === null) return out;
  if (Array.isArray(value)) value.forEach((v, i) => formEncode(v, `${prefix}[${i}]`, out));
  else if (typeof value === "object") {
    for (const [k, v] of Object.entries(value)) formEncode(v, prefix ? `${prefix}[${k}]` : k, out);
  } else out.append(prefix, String(value));
  return out;
}

export type CheckoutInput = {
  productName: string;
  priceYen: number;
  baseUrl: string;
  submitMessage: string;
  metadata: Record<string, string>;
  // この時刻（ミリ秒）を過ぎて支払えてしまう決済画面は作らない（予約の締め切り 11/15 0時・reservation.ts）。決済画面を作る直前に確かめる（10/22 Codexの見直し②）
  notAfter?: number;
};

// 一括払いの決済画面をつくる。届け先は日本だけ、電話番号も聞く（レターパックプラスの宛名）。
// 30分で切れる（先着の残りを数え直すため。Stripeで決められる最短）。
export class CheckoutClosedError extends Error {}

export async function createCheckoutSession(input: CheckoutInput): Promise<{ id: string; url: string }> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY がない");
  const expiresAt = Math.floor(Date.now() / 1000) + 30 * 60; // reservation.ts の CHECKOUT_MINUTES と同じ
  if (input.notAfter !== undefined && expiresAt * 1000 > input.notAfter) throw new CheckoutClosedError("予約の受付の締め切りを過ぎる決済画面は作らない");
  const body = formEncode({
    mode: "payment",
    locale: "ja",
    // カードだけ（コンビニ払いなど、あとから入金される払い方は使わない。画面の「クレジットカード」と合わせる・10/17 Codexの見直し③）
    allowed_payment_method_types: ["card"],
    line_items: [
      {
        quantity: 1,
        price_data: { currency: "jpy", unit_amount: input.priceYen, product_data: { name: input.productName } },
      },
    ],
    shipping_address_collection: { allowed_countries: ["JP"] },
    phone_number_collection: { enabled: true },
    custom_text: { submit: { message: input.submitMessage } },
    success_url: `${input.baseUrl}/reserve/done?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${input.baseUrl}/reserve`,
    expires_at: expiresAt,
    metadata: input.metadata,
    payment_intent_data: { metadata: input.metadata },
  });
  const res = await fetch(`${API}/checkout/sessions`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/x-www-form-urlencoded", "Stripe-Version": API_VERSION },
    body,
  });
  const json = (await res.json().catch(() => null)) as { id?: string; url?: string; error?: { message?: string } } | null;
  if (!res.ok || !json?.id || !json.url) throw new Error(`Stripe checkout ${res.status}: ${json?.error?.message ?? "unknown"}`);
  return { id: json.id, url: json.url };
}

// webhookの署名（Stripe-Signature: t=時刻,v1=署名）を確かめる。時刻が5分より古いものは受けない（https://docs.stripe.com/webhooks#verify-manually）。
export function verifyStripeSignature(payload: string, header: string | null, secret: string, nowSec = Math.floor(Date.now() / 1000)) {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const signatures = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !/^\d+$/.test(t) || !signatures.length) return false;
  if (Math.abs(nowSec - Number(t)) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${payload}`).digest();
  return signatures.some((s) => {
    const given = Buffer.from(s, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
