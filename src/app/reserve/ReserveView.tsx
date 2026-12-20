import Link from "next/link";
import { Screen } from "@/components/remori/ui";
import { CANCEL_POLICY, PAYMENT_METHOD, PRODUCT } from "@/lib/reservation-terms";
import { ReserveButton } from "./ReserveButton";

// 予約ページの中身（docs/reservation.md）。支払いボタンのある画面には、特定商取引法12条の6の6つ（中身と数・価格・支払いの時期と方法・
// 発送の時期・数のかぎり・キャンセル）と、15条の3のキャンセルのきまりを出す。見た目はデザイン部の予約ページ案が来たら合わせる。
// データの読み込みは page.tsx。見本は /dev/preview?s=reserve。
// embedded：予約サイト（ReserveSite）の中に、手続きの部分として入れるとき（画面の枠を付けない）
export function ReserveView({
  regularPrice,
  firstSlots,
  offer,
  embedded = false,
}: {
  regularPrice: number;
  firstSlots: number;
  offer: { priceYen: number; label: string; firstLeft: number; position: number; shipBy: string };
  embedded?: boolean;
}) {
  const rows: { term: string; desc: React.ReactNode }[] = [
    {
      term: "届くもの",
      desc: (
        <ul>
          {PRODUCT.contents.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      ),
    },
    {
      term: "価格",
      desc: (
        <>
          {offer.priceYen.toLocaleString("ja-JP")}円（税込・送料込み）・本体1体
          {offer.firstLeft > 0 && (
            <>
              <br />
              先着{firstSlots}名の予約価格（{(regularPrice - offer.priceYen).toLocaleString("ja-JP")}円引き）。残り{offer.firstLeft}体。そのあとは
              {regularPrice.toLocaleString("ja-JP")}円です。
            </>
          )}
        </>
      ),
    },
    { term: "支払い", desc: `予約するときに、${PAYMENT_METHOD}で支払います。` },
    {
      term: "発送",
      desc: `予約の順に発送します。いま予約すると${offer.position}番目で、${offer.shipBy}までに発送します。遅れるときは、メールでお知らせします。`,
    },
    {
      term: "キャンセル・返品",
      desc: (
        <ul>
          {CANCEL_POLICY.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      ),
    },
  ];

  const body = (
    <>
      <p className="r-heading">{PRODUCT.name}</p>
      <div className="r-legal">
        <dl className="r-legal-table">
          {rows.map((r) => (
            <div key={r.term}>
              <dt>{r.term}</dt>
              <dd>{r.desc}</dd>
            </div>
          ))}
        </dl>
      </div>
      <ReserveButton priceYen={offer.priceYen} />
      <p className="r-caption r-center r-reserve-links">
        <Link href="/terms" className="r-text-link">
          利用規約
        </Link>
        {"　"}
        <Link href="/legal" className="r-text-link">
          特定商取引法にもとづく表記
        </Link>
        {"　"}
        <Link href="/privacy" className="r-text-link">
          個人情報の扱い
        </Link>
      </p>
    </>
  );
  if (embedded) return body;
  return (
    <Screen title="予約" back="/" showBook={false}>
      {body}
    </Screen>
  );
}
