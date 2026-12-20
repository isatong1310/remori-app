import type { Metadata } from "next";
import { Screen } from "@/components/remori/ui";
import { BEFORE_LAUNCH_NOTICE, CANCEL_POLICY, CONTACT_EMAIL, PAYMENT_METHOD, POLICY_IS_DRAFT, PRODUCT } from "@/lib/reservation-terms";
import { reservationConfig, reservationState, shipPlanLines } from "@/lib/server/reservation";

export const metadata: Metadata = {
  title: "特定商取引法にもとづく表記｜REMORI",
  description: "REMORIの底にさわると、あなたの思い出が開く。2026年12月4日 発売。",
};
export const dynamic = "force-dynamic";

// 予約受付（11/1）の前に出す版（2026-10-17 案。社長の確認待ち）。項目は特定商取引法11条と施行規則23条から。
// 住所と電話番号は、法11条ただし書・施行規則25条2項で「請求があれば遅滞なく開示」にできる（全部の金額・支払時期・発送時期・キャンセルのきまりは省けない）。
// ただし前払いの予約では、支払いを受けたら送るメール（法13条・施行規則37条）に名前・住所・電話番号が要る（docs/reservation.md）。
// 黄色の印（Todo）は社長が決める所。販売者の名前・発送の期限・先着の数は、予約と同じ環境変数から読む（入れたら印が消える）。
// キャンセルのきまりは reservation-terms.ts の POLICY_IS_DRAFT を false にしたら印が消える（10/17 Codexの見直し⑤）。
function Todo({ children }: { children: React.ReactNode }) {
  return <mark className="r-legal-todo">{children}</mark>;
}

function rows(): { term: string; desc: React.ReactNode }[] {
  const env = (name: string) => process.env[name]?.trim() || "";
  const seller = env("SELLER_NAME");
  // 11/2 社長：古い設定が残っていても、受付中でなければ販売条件を出さない。
  const config = reservationConfig();
  const open = reservationState(config) === "open";
  const shipLines = config ? shipPlanLines(config.shipPlan) : [];
  const slots = config?.firstSlots ? String(config.firstSlots) : "";
  const first = config?.firstPrice ?? 0;
  const regular = config?.regularPrice ?? 0;
  const priced = first > 0 && regular > 0;
  return [
  { term: "販売業者", desc: seller || <Todo>（決めること：名前。個人で売るときは本名）</Todo> },
  {
    term: "所在地・電話番号",
    desc: "請求があれば、遅滞なくメールでお知らせします。下のメールアドレスへご連絡ください（費用はかかりません）。",
  },
  { term: "メールアドレス", desc: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> },
  { term: "商品・数量", desc: PRODUCT.name },
  {
    term: "販売価格",
    desc: open ? (
      <>
        予約・購入のページに、税込・送料込みで表示します。
      </>
    ) : BEFORE_LAUNCH_NOTICE,
  },
  {
    term: "価格のほかにかかるお金",
    desc: open ? (
      <>
        ありません（送料は価格に入っています）。インターネットの通信料は、お客さまの負担です。
      </>
    ) : BEFORE_LAUNCH_NOTICE,
  },
  { term: "支払いの方法", desc: open ? PAYMENT_METHOD : BEFORE_LAUNCH_NOTICE },
  { term: "支払いの時期", desc: open ? "予約するときに支払います。" : BEFORE_LAUNCH_NOTICE },
  {
    term: "届く時期",
    desc: open ? (
      <>
        {shipLines.length > 1 ? (
          <>
            予約の順に発送します。
            <br />
            {shipLines.join("／")}
          </>
        ) : shipLines.length === 1 ? (
          `${shipLines[0]}に発送します`
        ) : (
          <Todo>（決めること：発送の時期。11月1日は予約受付の開始日で、発送日ではありません）</Todo>
        )}
        。予約のときに、何番目の予約か・いつまでに発送するかを表示します。遅れるときは、メールでお知らせします。
      </>
    ) : BEFORE_LAUNCH_NOTICE,
  },
  {
    term: "数のかぎり",
    desc:
      !open ? BEFORE_LAUNCH_NOTICE : slots && priced ? (
        `初回の予約価格（${first.toLocaleString("ja-JP")}円）は先着${slots}名。なくなったら${regular.toLocaleString("ja-JP")}円になります。`
      ) : (
        <Todo>（決めること：初回の予約価格は先着○名。なくなったら通常の価格になる）</Todo>
      ),
  },
  {
    term: "キャンセル・返品",
    desc: open ? (
      <>
        {POLICY_IS_DRAFT && <Todo>（決めること。案）</Todo>}
        <ul>
          {CANCEL_POLICY.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </>
    ) : BEFORE_LAUNCH_NOTICE,
  },
  {
    term: "使うのに必要なもの",
    desc: (
      <>
        NFC（タッチで読み取る機能）が使えるiPhone・Androidのスマートフォン、インターネットの接続、メールを受け取れるアドレス。
        <br />
        思い出を記録して見返すのは、iPhone・Androidのアプリで行います（iOS 16.4以上・Android 7.0以上）。思い出（動画・話したこと・いまのきみ）はREMORIの底にさわったときだけ開き、アプリだけでは開けません。ウェブでは使えません。
      </>
    ),
  },
  ];
}

export default function Legal() {
  return (
    <Screen title="特定商取引法にもとづく表記" back="/" showBook={false}>
      <div className="r-legal">
        <dl className="r-legal-table">
          {rows().map((r) => (
            <div key={r.term}>
              <dt>{r.term}</dt>
              <dd>{r.desc}</dd>
            </div>
          ))}
        </dl>
        <p className="r-caption">2026年10月29日 更新</p>
      </div>
    </Screen>
  );
}
