import {
  OrderNotYet,
  alertPaidWhileClosed,
  markRefundFailed,
  markRefunded,
  notifyOrder,
  recordPaidOrder,
  reservationConfig,
  type StripeCheckoutSession,
} from "@/lib/server/reservation";
import { verifyStripeSignature } from "@/lib/server/stripe";

// Stripeからの知らせ（webhook）。Stripeの管理画面で、この URL と次のイベントを登録する（docs/reservation.md）：
//   checkout.session.completed → 注文を1行入れて、特定商取引法13条の通知メールを送る
//   charge.refunded            → 全額の返金なら、先にキャンセルにしてから返金のメールを送る
//   refund.failed              → 返金の失敗を注文に残し、社長に知らせる
// Originを持たないので proxy.ts の確認は通さず、代わりに署名を確かめる。失敗したら500を返す（Stripeが3日間送り直す）。
// ログには、イベントのIDと種類と理由だけを出す（名前・住所・電話は出さない・10/17 Codexの見直し⑫）。
export async function POST(request: Request) {
  const payload = await request.text();
  const secret = process.env.STRIPE_WEBHOOK_SECRET ?? "";
  if (!verifyStripeSignature(payload, request.headers.get("stripe-signature"), secret)) {
    return new Response("bad signature", { status: 400 });
  }
  const event = JSON.parse(payload) as { id: string; type: string; created: number; data: { object: unknown } };

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as StripeCheckoutSession;
      // 受付を閉じているかは、最初に注文を記録したときに決めて注文に残す（閉じるときは scripts/orders.mjs close で決済画面を失効させる）
      // 受付の中の支払いかは、支払った時刻で確かめる（11/14 23:59の支払いの知らせが0時をまたいで届いても、受付の中として扱う）
      const result = await recordPaidOrder(session, event.created, !reservationConfig(process.env, { paidAt: event.created * 1000 }));
      if ("skip" in result) {
        console.warn("checkout not recorded", event.id, result.skip);
      } else {
        // 閉じたあとの支払いは、お客さんへの通知より先に社長へ知らせる（通知が失敗しても、社長への知らせは抜けない）
        if ((await alertPaidWhileClosed(result.order)) === "needsCheck") console.error("closed-payment alert needs a manual check", event.id, result.order.id.slice(0, 8));
        const config = reservationConfig(process.env, { forNotice: true });
        if (!config) throw new Error("販売業者の情報かメールの鍵がなく、通知を送れない");
        const notice = await notifyOrder(result.order, config.seller);
        if (notice === "needsCheck") console.error("order notice needs a manual check", event.id, result.order.id.slice(0, 8));
      }
    } else if (event.type === "charge.refunded") {
      const notice = await markRefunded(event.data.object as { payment_intent?: string | null; refunded?: boolean });
      if (notice === "needsCheck") console.error("refund notice needs a manual check", event.id);
    } else if (event.type === "refund.failed") {
      await markRefundFailed(event.data.object as { payment_intent?: string | null; status?: string | null; id?: string });
    }
  } catch (e) {
    const reason = e instanceof OrderNotYet ? "order-not-yet" : e instanceof Error ? (e as { code?: string }).code ?? e.name : "unknown";
    console.error("stripe webhook failed", event.id, event.type, reason);
    return new Response("retry", { status: 500 });
  }
  return Response.json({ received: true });
}
