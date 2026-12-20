import "server-only";
import { supabase } from "./clients";
import { CANCEL_POLICIES, CONTACT_EMAIL, CURRENT_POLICY, NOTICE_CONSENT, POLICY_IS_DRAFT, PRODUCT, PRODUCTS_BY_POLICY, TERMS_UNDECIDED } from "@/lib/reservation-terms";

// 予約（前払い）の中身（docs/reservation.md）。Stripeとの通信は stripe.ts、画面は /reserve。
// 価格・先着の数・発送の期限・販売業者の名前と住所と電話番号は、社長が決めて環境変数に入れる（住所と電話はコードに書かない）。
// 受付を開くのは、支払いを受けたあとの処理（注文の記録・13条の通知）に要るものが全部そろったときだけ（10/17 Codexの見直し④）。

// 発送の期限は、予約の順で分ける（10/22 社長「上限なしでいけるな。そう、注文順」）。upTo：この番目までの予約（null は残り全部）
export type ShipStep = { upTo: number | null; date: string };

export type ReservationConfig = {
  firstPrice: number;
  regularPrice: number;
  firstSlots: number;
  shipPlan: ShipStep[];
  seller: { name: string; address: string; phone: string };
};

// RESERVE_SHIP_PLAN の例「50=2026年11月22日;100=2026年11月29日;*=2026年12月13日」（番目は小さい順、最後は「*」＝残り全部。受付の上限はない）。
// 書かれていなければ RESERVE_SHIP_BY（全員同じ期限）。どちらもない・形がおかしいときは null（受付を開かない）。
// 期限は「2026年11月22日」の形だけ（実在する日）。番目が進むほど、同じ日か遅い日（後の注文ほど早い約束にならない・10/22 Codexの見直し④）
const DATE = /^(\d{4})年(\d{1,2})月(\d{1,2})日$/;
function dayNumber(date: string) {
  const m = date.match(DATE);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? t : null;
}
export function parseShipPlan(plan: string | undefined, single: string | undefined): ShipStep[] | null {
  const text = plan?.trim();
  if (!text) {
    const one = single?.trim() ?? "";
    return one && dayNumber(one) !== null ? [{ upTo: null, date: one }] : null;
  }
  const steps: ShipStep[] = [];
  let lastDay = -Infinity;
  for (const part of text.split(";")) {
    const m = part.trim().match(/^(\d+|\*)=(.+)$/);
    if (!m) return null;
    const upTo = m[1] === "*" ? null : Number(m[1]);
    const date = m[2].trim();
    const day = dayNumber(date);
    const prev = steps[steps.length - 1];
    if (day === null || day < lastDay || upTo === 0 || (prev && (prev.upTo === null || (upTo !== null && upTo <= prev.upTo)))) return null;
    lastDay = day;
    steps.push({ upTo, date });
  }
  return steps.length > 0 && steps[steps.length - 1].upTo === null ? steps : null;
}

// position 番目の予約の、発送の期限
export function shipByFor(plan: ShipStep[], position: number) {
  return (plan.find((s) => s.upTo === null || position <= s.upTo) ?? plan[plan.length - 1]).date;
}

// ページと特商法の表記に出す、予約の順と発送の期限の一覧（例「1〜50番目：2026年11月22日まで」）
export function shipPlanLines(plan: ShipStep[]) {
  let from = 1;
  return plan.map((s) => {
    const line = s.upTo === null ? (plan.length === 1 ? `${s.date}まで` : `${from}番目から：${s.date}まで`) : `${from}〜${s.upTo}番目：${s.date}まで`;
    if (s.upTo !== null) from = s.upTo + 1;
    return line;
  });
}

// forNotice：受付を閉じた（RESERVE_OPEN を外した）あとに届いた支払いにも、通知のメールは送る。
// 予約の受付は、2026年11月1日0時（日本時間）より前には開かない（10/21 社長「予約受け付け開始は11月1日」）。
// 日付を過ぎても、下の条件（きまり・Stripe・メール・価格・発送の時期・販売業者）がそろうまでは開かない（10/21 社長「有料予約を開始することは分けて」）
export const RESERVE_OPENS_AT = Date.parse("2026-11-01T00:00:00+09:00");
// 予約の受付は11月14日まで（10/22 社長「11月1日から11月14日までの2週間」）。15日0時からは開かない（閉じたあとに届いた支払いの通知は送る）
export const RESERVE_CLOSES_AT = Date.parse("2026-11-15T00:00:00+09:00");
// 決済画面は30分有効（Stripeの最短・stripe.ts）。0時を過ぎて支払えないよう、新しい決済画面は11/14 23:30まで（10/22 Codexの見直し②）
export const CHECKOUT_MINUTES = 30;
export const RESERVE_LAST_CHECKOUT_AT = RESERVE_CLOSES_AT - CHECKOUT_MINUTES * 60_000;
// 予約サイトに出す受付の状態：before＝11/1より前／preparing＝11/1を過ぎたが条件がそろっていない／open＝受け付けている／closed＝11/14 23:30で終わった
export type ReservationState = "before" | "preparing" | "open" | "closed";
export function reservationState(config: ReservationConfig | null, now: number = Date.now()): ReservationState {
  if (now >= RESERVE_LAST_CHECKOUT_AT) return "closed";
  return config ? "open" : now < RESERVE_OPENS_AT ? "before" : "preparing";
}
export function reservationConfig(
  env: Record<string, string | undefined> = process.env,
  // paidAt：支払いが受付の中だったかを、届いた支払いの時刻で確かめるとき（webhook）。0時までの支払いは受付の中
  { forNotice = false, now = Date.now(), paidAt }: { forNotice?: boolean; now?: number; paidAt?: number } = {},
): ReservationConfig | null {
  const filled = (name: string) => !!env[name]?.trim();
  if (!forNotice) {
    const at = paidAt ?? now;
    const end = paidAt === undefined ? RESERVE_LAST_CHECKOUT_AT : RESERVE_CLOSES_AT;
    // 手元の通しテストだけ開始日を早める。本番・未指定の環境・テスト用でない鍵では必ず通常の開始日を使う。
    // 終了日と、鍵・販売条件の確認は変えない。支払い時刻の判定にも同じ開始日を使う。
    const testOpensAt = (env.NODE_ENV === "development" || env.NODE_ENV === "test") && env.STRIPE_SECRET_KEY?.startsWith("sk_test_")
      ? Date.parse(env.RESERVE_TEST_OPENS_AT ?? "")
      : NaN;
    const opensAt = Number.isFinite(testOpensAt) ? Math.min(RESERVE_OPENS_AT, testOpensAt) : RESERVE_OPENS_AT;
    if (at < opensAt || at >= end || env.RESERVE_OPEN !== "1" || POLICY_IS_DRAFT || TERMS_UNDECIDED.length > 0) return null;
    if (!filled("STRIPE_SECRET_KEY") || !filled("STRIPE_WEBHOOK_SECRET")) return null;
  }
  if (!filled("RESEND_API_KEY")) return null;
  const firstPrice = Number(env.RESERVE_FIRST_PRICE);
  const regularPrice = Number(env.RESERVE_REGULAR_PRICE);
  const firstSlots = Number(env.RESERVE_FIRST_SLOTS ?? "0");
  const shipPlan = parseShipPlan(env.RESERVE_SHIP_PLAN, env.RESERVE_SHIP_BY);
  const seller = { name: env.SELLER_NAME?.trim() ?? "", address: env.SELLER_ADDRESS?.trim() ?? "", phone: env.SELLER_PHONE?.trim() ?? "" };
  const yen = (n: number) => Number.isInteger(n) && n >= 50; // Stripeの日本円の最低額
  if (!yen(firstPrice) || !yen(regularPrice) || !Number.isInteger(firstSlots) || firstSlots < 0) return null;
  if (!shipPlan || !seller.name || !seller.address || !seller.phone) return null;
  return { firstPrice, regularPrice, firstSlots, shipPlan, seller };
}

// position：いま予約すると何番目か。shipBy：その番目の発送の期限（決済に持たせ、注文と通知に残す）
export type Offer = { priceYen: number; label: string; firstLeft: number; position: number; shipBy: string };

// 先着の残りは、支払いが済んだ数（キャンセルは数えない）から出す。偽の残り数は出さない（docs/sales-plan.md）。
// 何番目かも同じ数から出す。同時に押した2人が同じ番目になることはある（そのときは、早い方の期限で2人とも受ける）
export async function currentOffer(config: ReservationConfig): Promise<Offer> {
  const { count, error } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("product", PRODUCT.id)
    .in("status", ["paid", "shipped"]);
  if (error) throw error;
  const paid = count ?? 0;
  const firstLeft = Math.max(0, config.firstSlots - paid);
  const position = paid + 1;
  const shipBy = shipByFor(config.shipPlan, position);
  return firstLeft > 0
    ? { priceYen: config.firstPrice, label: "先着の予約価格", firstLeft, position, shipBy }
    : { priceYen: config.regularPrice, label: "価格", firstLeft: 0, position, shipBy };
}

// 決済画面に持たせる印。webhookで「この予約ページから出した決済か」と、買った時点の約束（発送の期限・キャンセルのきまり・同意）を確かめる。
export const CHECKOUT_SOURCE = "remori-reserve";
export function checkoutMetadata(priceYen: number, shipBy: string, consentAt: string) {
  return {
    source: CHECKOUT_SOURCE,
    product: PRODUCT.id,
    price_yen: String(priceYen),
    ship_by: shipBy,
    policy: CURRENT_POLICY,
    notice_consent: NOTICE_CONSENT.version,
    notice_consent_at: consentAt,
  };
}

type StripeAddress = { postal_code?: string | null; state?: string | null; city?: string | null; line1?: string | null; line2?: string | null };
type StripeShipping = { name?: string | null; address?: StripeAddress | null } | null;
export type StripeCheckoutSession = {
  id: string;
  payment_status?: string;
  payment_intent?: string | null;
  amount_total?: number | null;
  currency?: string | null;
  customer_details?: { email?: string | null; name?: string | null; phone?: string | null; address?: StripeAddress | null } | null;
  collected_information?: { shipping_details?: StripeShipping } | null;
  shipping_details?: StripeShipping;
  metadata?: Record<string, string> | null;
};

export type OrderRow = {
  id: string;
  stripe_session_id: string;
  stripe_payment_intent: string | null;
  email: string;
  name: string;
  postal_code: string;
  address: string;
  phone: string | null;
  product: string;
  price_yen: number;
  quantity: number;
  status: "paid" | "canceled" | "shipped";
  paid_at: string;
  ship_by: string;
  policy_version: string;
  notice_consent_at: string;
  notice_attempted_at: string | null;
  notified_at: string | null;
  canceled_at: string | null;
  cancel_notified_at: string | null;
  refund_status: "refunded" | "failed" | null;
  paid_while_closed?: boolean;
  closed_alert_attempted_at?: string | null;
  closed_alerted_at?: string | null;
};

// 決済画面の中身を、注文の1行にする。この予約ページから出した日本円の決済で、支払い済み・届け先があるものだけ。
// 入れないときは理由を返す（ログには理由と決済のIDだけを出す。名前・住所は出さない）。
export function orderFromSession(s: StripeCheckoutSession, paidAtSec: number) {
  const m = s.metadata ?? {};
  if (m.source !== CHECKOUT_SOURCE || m.product !== PRODUCT.id || (s.currency ?? "").toLowerCase() !== "jpy") return { skip: "not-ours" as const };
  if (s.payment_status !== "paid") return { skip: "unpaid" as const };
  if (!m.ship_by || !m.policy || !CANCEL_POLICIES[m.policy] || !m.notice_consent_at) return { skip: "missing-terms" as const };
  const ship = s.collected_information?.shipping_details ?? s.shipping_details ?? null;
  const addr = ship?.address ?? s.customer_details?.address ?? null;
  const email = s.customer_details?.email?.trim();
  const name = (ship?.name ?? s.customer_details?.name)?.trim();
  const price = s.amount_total ?? NaN;
  if (!email || !name || !addr?.postal_code || !Number.isInteger(price) || price <= 0) return { skip: "missing-address" as const };
  return {
    row: {
      stripe_session_id: s.id,
      stripe_payment_intent: s.payment_intent ?? null,
      email,
      name,
      postal_code: addr.postal_code,
      address: [addr.state, addr.city, addr.line1, addr.line2].filter(Boolean).join(" "),
      phone: s.customer_details?.phone ?? null,
      product: PRODUCT.id,
      price_yen: price,
      quantity: 1,
      status: "paid" as const,
      paid_at: new Date(paidAtSec * 1000).toISOString(),
      ship_by: m.ship_by,
      policy_version: m.policy,
      notice_consent_at: m.notice_consent_at,
    },
  };
}

// 同じ決済の知らせが何度来ても1行だけ。すでにあれば、その行を返す。
// closed：いま受付を閉じているか。最初に記録したときの値だけを残す（あとで受付を開き直してから送り直しが来ても、閉じたあとの支払いのまま）
export async function recordPaidOrder(s: StripeCheckoutSession, paidAtSec: number, closed = false): Promise<{ order: OrderRow } | { skip: string }> {
  const made = orderFromSession(s, paidAtSec);
  if (!made.row) return { skip: made.skip ?? "unknown" };
  const { data, error } = await supabase
    .from("orders")
    .upsert({ ...made.row, paid_while_closed: closed }, { onConflict: "stripe_session_id", ignoreDuplicates: true })
    .select()
    .maybeSingle();
  if (error) throw error;
  if (data) return { order: data as OrderRow };
  const existing = await supabase.from("orders").select("*").eq("stripe_session_id", s.id).single();
  if (existing.error) throw existing.error;
  return { order: existing.data as OrderRow };
}

const yen = (n: number) => `${n.toLocaleString("ja-JP")}円`;
const jstDate = (iso: string) =>
  new Date(iso).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "long", day: "numeric" });

// 支払いを受けたら送る通知（特定商取引法13条・施行規則37条）：①受けたこと ②販売業者の名前・住所・電話番号 ③受け取った金額
// ④受け取った日 ⑤商品名と数 ⑥発送の時期。発送の期限とキャンセルのきまりは、買った時点のもの（注文に残した版）を使う。
export function orderNotice(order: OrderRow, seller: ReservationConfig["seller"]) {
  const policy = CANCEL_POLICIES[order.policy_version] ?? [];
  const product = PRODUCTS_BY_POLICY[order.policy_version] ?? PRODUCT;
  const subject = "【REMORI】ご予約を受け付けました";
  const text = [
    `${order.name} さま`,
    "",
    "REMORIのご予約を受け付けました。",
    "このメールは、特定商取引法にもとづく通知です。届くまで保管してください。",
    "",
    "■ ご予約の内容",
    `商品：${product.name} × ${order.quantity}`,
    `（${product.contents.join("／")}）`,
    `お受け取りした金額：${yen(order.price_yen)}（税込・送料込み）`,
    `お受け取りした日：${jstDate(order.paid_at)}`,
    `発送：${order.ship_by}までに発送します`,
    `お届け先：〒${order.postal_code} ${order.address} ${order.name} さま`,
    `ご予約の番号：${order.id.slice(0, 8)}`,
    "",
    "■ キャンセル・返品",
    ...policy.map((line) => `・${line}`),
    `キャンセルは、このメールに返信するか、${CONTACT_EMAIL} へご連絡ください。`,
    "",
    "■ 販売業者",
    `名前：${seller.name}`,
    `住所：${seller.address}`,
    `電話番号：${seller.phone}`,
    `メール：${CONTACT_EMAIL}`,
  ].join("\n");
  return { subject, text };
}

export function cancelNotice(order: OrderRow) {
  return {
    subject: "【REMORI】ご予約のキャンセルと返金",
    text: [
      `${order.name} さま`,
      "",
      `ご予約（番号 ${order.id.slice(0, 8)}）のキャンセルを受け付け、${yen(order.price_yen)}をカードに返金しました。`,
      "カード会社によって、明細に出るまで日にちがかかることがあります。",
      "",
      `わからないことは ${CONTACT_EMAIL} へご連絡ください。`,
    ].join("\n"),
  };
}

// Resendで送る（ログインのメールと同じ差出人）。同じ通知を2回送らないよう、Idempotency-Key を付ける（24時間有効）。
export async function sendMail(to: string, mail: { subject: string; text: string }, idempotencyKey: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY がない");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "idempotency-key": idempotencyKey },
    body: JSON.stringify({ from: "REMORI <no-reply@remori.jp>", to: [to], reply_to: CONTACT_EMAIL, subject: mail.subject, text: mail.text }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}`);
}

// Resendの重複防止は24時間。最初に送ろうとしてから23時間をこえたら、送ったか分からないので自動では送らない（社長が確かめる）。
const RESEND_WINDOW_MS = 23 * 60 * 60 * 1000;
export type NoticeResult = "sent" | "already" | "needsCheck" | "canceled";

// 13条の通知を送る。送ろうとした時刻を先に残し、送れたら送った時刻を残す。送れなかったら投げる（webhookが500を返し、Stripeが送り直す）。
export async function notifyOrder(order: OrderRow, seller: ReservationConfig["seller"], now = Date.now()): Promise<NoticeResult> {
  if (order.notified_at) return "already";
  // 送る直前に、いまの状態を読み直す（通知の失敗 → 返金 → Stripeの送り直し、の順でも、キャンセル済みの人に「受け付けました」を送らない・10/22 Codexの最後の確認②）
  const { data: current, error: readError } = await supabase.from("orders").select("status").eq("id", order.id).maybeSingle();
  if (readError) throw readError;
  if ((current?.status ?? order.status) === "canceled") return "canceled";
  if (order.notice_attempted_at && now - Date.parse(order.notice_attempted_at) > RESEND_WINDOW_MS) return "needsCheck";
  if (!order.notice_attempted_at) {
    const { error } = await supabase.from("orders").update({ notice_attempted_at: new Date(now).toISOString() }).eq("id", order.id).is("notice_attempted_at", null);
    if (error) throw error;
  }
  await sendMail(order.email, orderNotice(order, seller), `order-notice/${order.id}`);
  const { error } = await supabase.from("orders").update({ notified_at: new Date(now).toISOString() }).eq("id", order.id);
  if (error) throw error;
  return "sent";
}

// 全額の返金（社長がStripeの管理画面で行う）を受けて、先にキャンセルにしてから、返金のメールを送る（10/17 Codexの見直し②）。
// 注文の知らせより先に返金の知らせが届いたら投げる（webhookが500を返し、Stripeが少しあとで送り直す。そのころには注文がある）（同①）。
export class OrderNotYet extends Error {}
export async function markRefunded(charge: { payment_intent?: string | null; refunded?: boolean }, now = Date.now()) {
  if (!charge.refunded || !charge.payment_intent) return null;
  const { data: order, error } = await supabase.from("orders").select("*").eq("stripe_payment_intent", charge.payment_intent).maybeSingle();
  if (error) throw error;
  if (!order) throw new OrderNotYet("注文がまだない");
  if (order.status !== "canceled") {
    const updated = await supabase
      .from("orders")
      .update({ status: "canceled", canceled_at: new Date(now).toISOString(), refund_status: "refunded" })
      .eq("id", order.id)
      .in("status", ["paid", "shipped"]);
    if (updated.error) throw updated.error;
  }
  // 同時の知らせでも、最初に記録されたキャンセル日時から数える。DBの更新だけ失敗した場合も、
  // Resendの重複防止が切れたあとに返金メールを重ねて送らない（予約の通知と同じ23時間）。
  const current = await supabase.from("orders").select("*").eq("id", order.id).single();
  if (current.error) throw current.error;
  const canceled = current.data as OrderRow;
  if (!canceled.cancel_notified_at) {
    const canceledAt = Date.parse(canceled.canceled_at ?? "");
    if (!Number.isFinite(canceledAt) || now - canceledAt > RESEND_WINDOW_MS) return "needsCheck" as const;
    await sendMail(canceled.email, cancelNotice(canceled), `order-cancel/${order.id}`);
    const done = await supabase.from("orders").update({ cancel_notified_at: new Date(now).toISOString() }).eq("id", order.id);
    if (done.error) throw done.error;
  }
  return canceled;
}

// 返金があとから失敗したとき（同⑩）。注文に印を付け、社長にメールで知らせる（お客さんには送らない。社長がStripeで確かめて連絡する）。
export async function markRefundFailed(refund: { payment_intent?: string | null; status?: string | null; id?: string }) {
  if (refund.status !== "failed" || !refund.payment_intent) return null;
  const { data: order, error } = await supabase.from("orders").select("id, refund_status").eq("stripe_payment_intent", refund.payment_intent).maybeSingle();
  if (error) throw error;
  if (!order) throw new OrderNotYet("注文がまだない");
  if (order.refund_status === "failed") return order;
  await sendMail(
    CONTACT_EMAIL,
    {
      subject: "【REMORI・社長へ】返金が失敗しました",
      text: `ご予約（番号 ${String(order.id).slice(0, 8)}）の返金が、Stripeで失敗しました。Stripeの管理画面で返金（${refund.id ?? ""}）を確かめて、お客さんに連絡してください。`,
    },
    `refund-failed/${refund.id ?? order.id}`,
  );
  const updated = await supabase.from("orders").update({ refund_status: "failed" }).eq("id", order.id);
  if (updated.error) throw updated.error;
  return order;
}

// 受付を閉じたあとに支払いが届いたとき（閉じる前に開いた決済画面で、30分以内に払われた）：注文は残し（お金は受け取っている）、
// 社長にだけ知らせて、受け付けるか返金するかを決めてもらう。お客さんへの予約の通知（法律で決まっている）より先に送り、1回だけ（10/21 Codexの見直し①）
// Resendの重複防止は24時間なので、最初に送ろうとしてから23時間をこえたら自動では送らない（scripts/orders.mjs の一覧に「確かめが要る」で出る・10/21 Codexの見直し）
export async function alertPaidWhileClosed(order: OrderRow, now = Date.now()): Promise<"sent" | "skipped" | "needsCheck"> {
  if (!order.paid_while_closed || order.closed_alerted_at) return "skipped";
  if (order.closed_alert_attempted_at && now - Date.parse(order.closed_alert_attempted_at) > 23 * 60 * 60 * 1000) return "needsCheck";
  if (!order.closed_alert_attempted_at) {
    const at = new Date(now).toISOString();
    const marked = await supabase.from("orders").update({ closed_alert_attempted_at: at }).eq("id", order.id);
    if (marked.error) throw marked.error;
  }
  await sendMail(
    CONTACT_EMAIL,
    {
      subject: "【REMORI・社長へ】受付を閉じたあとに、支払いがありました",
      text: `ご予約（番号 ${String(order.id).slice(0, 8)}）の支払いが、予約の受付を閉じたあとに届きました（閉じる前に開いた決済画面からの支払いです）。お客さんへの予約の通知は、この知らせのあとに送ります（送れたかは scripts/orders.mjs の一覧で確かめられます）。受け付けるか、Stripeの管理画面で返金するかを決めてください。`,
    },
    `paid-while-closed/${order.id}`,
  );
  const { error } = await supabase.from("orders").update({ closed_alerted_at: new Date(now).toISOString() }).eq("id", order.id);
  if (error) throw error;
  return "sent";
}

// 支払いのあとの画面（/reserve/done）に出す分。セッションIDを知っている本人だけが開く。
export async function orderBySession(sessionId: string) {
  const { data, error } = await supabase
    .from("orders")
    .select("id, name, price_yen, quantity, paid_at, status, notified_at")
    .eq("stripe_session_id", sessionId)
    .maybeSingle();
  if (error) throw error;
  return data as Pick<OrderRow, "id" | "name" | "price_yen" | "quantity" | "paid_at" | "status" | "notified_at"> | null;
}
