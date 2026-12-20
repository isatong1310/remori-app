import type { Metadata } from "next";
import Link from "next/link";
import { Hero, Pouch, Screen } from "@/components/remori/ui";
import { orderBySession } from "@/lib/server/reservation";
import { PRODUCT } from "@/lib/reservation-terms";

export const metadata: Metadata = {
  title: "予約を受け付けました｜REMORI",
};
export const dynamic = "force-dynamic";

// Stripeの決済のあとに戻ってくる画面。注文はStripeからの知らせ（webhook）で入るので、数秒おくれることがある。
// 注文とメールの今の状態に合わせて言葉を変える（10/17 Codexの見直し⑬）。
export default async function ReserveDone(props: PageProps<"/reserve/done">) {
  const { session_id } = await props.searchParams;
  const sessionId = typeof session_id === "string" && /^cs_[A-Za-z0-9_]{10,200}$/.test(session_id) ? session_id : null;
  const order = sessionId ? await orderBySession(sessionId).catch(() => null) : null;

  return (
    <Screen title="予約" back="/" showBook={false}>
      {order ? (
        <>
          <Hero mood="happy" size="small" />
          <Pouch>
            {order.status === "canceled" ? (
              <p>この予約は、キャンセルされています。</p>
            ) : (
              <p>
                {order.name} さん、予約を受け付けました。
                <br />
                {order.notified_at ? "確認のメールを送りました。" : "確認のメールを送っています。数分のうちに届きます。"}
              </p>
            )}
          </Pouch>
          <dl className="r-legal-table">
            <div>
              <dt>商品</dt>
              <dd>
                {PRODUCT.name} × {order.quantity}
              </dd>
            </div>
            <div>
              <dt>お受け取りした金額</dt>
              <dd>{order.price_yen.toLocaleString("ja-JP")}円（税込・送料込み）</dd>
            </div>
            <div>
              <dt>ご予約の番号</dt>
              <dd>{order.id.slice(0, 8)}</dd>
            </div>
          </dl>
        </>
      ) : (
        <Pouch>
          <p>
            支払いを確かめています。
            <br />
            数分のうちに、確認のメールが届きます。届かないときは、remori.official@gmail.com へご連絡ください。
          </p>
        </Pouch>
      )}
      <p className="r-caption r-center">
        <Link href="/" className="r-text-link">
          トップへ
        </Link>
      </p>
    </Screen>
  );
}
