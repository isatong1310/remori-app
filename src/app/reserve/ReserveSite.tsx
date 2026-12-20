import Link from "next/link";
import Image from "next/image";
import { Icon, Logo, Screen } from "@/components/remori/ui";
import { PreregisterForm } from "@/app/PreregisterForm";
import { SnsLinks } from "@/components/remori/SnsLinks";
import { CANCEL_POLICY, PLANNED, POLICY_IS_DRAFT, PRODUCT } from "@/lib/reservation-terms";
import { currentOffer, reservationConfig, reservationState, shipPlanLines } from "@/lib/server/reservation";
import { ReserveView } from "./ReserveView";

// 予約サイト：商品の内容・使い方・受付状況・発送予定・注意事項を確かめる所。トップ（/）と /reserve で同じものを出す。
// 11/2 社長：12/4発売の案内とメール登録だけ。価格・支払い・従来の条件は受付中にだけ出す。
// 長い説明は「くわしく」へ。受付の判定と、予約を受ける処理は変えない。
// 偽の残り数・急がせる言葉は使わない（残りは支払いが済んだ数から出す本当の数だけ）。他社の名前は出さない。
// 受付の状態はサーバーで決める（reservation.ts：11/1より前・11/14を過ぎた・きまりが下書き・鍵や価格や発送の期限が欠けている → 閉じる）。
const STEPS = [
  { word: "さわる", text: "REMORIの底にさわると、あなたの思い出が開く" },
  { word: "選ぶ", text: "残したい写真と動画を、20まで選ぶ" },
  { word: "話す", text: "選んだ写真と動画を見ながら、REMORIにそのときのことを話す" },
  { word: "結ぶ", text: "写真と動画と、話した言葉から思い出の動画ができて、REMORIに結ばれる" },
  { word: "また出会う", text: "あとでREMORIの底にさわると、その思い出の動画・話したこと・いまのきみがまた開く" },
];

// 話す → 動画になる → 自分がわかる（10/22 社長「話して動画になって自分がわかるまでがある」）
const FLOW = [
  { word: "話す", text: "思い出の写真と動画を見ながら、REMORIにそのときのことを話す。" },
  { word: "動画になる", text: "写真と動画と、話した言葉から、思い出の動画ができる。動画は、REMORIに結ばれる。" },
  { word: "自分がわかる", text: "思い出を重ねるほど、前とくらべて、自分の変わったところが見えてくる。" },
];

const SPECS: { term: string; desc: string }[] = [
  { term: "届くもの", desc: "REMORI（本体1体）。家に飾るお守り。大きさは実物で確かめています（確認中）。底にNFCが入っています。" },
  { term: "アプリの中の本", desc: "1つの思い出が1ページになり、6つで1冊が完成します。" },
  { term: "使うのに必要なもの", desc: "NFCで読み取れるiPhone（iOS 16.4以上）・Android（7.0以上）のスマホ、REMORIのアプリ、インターネット。" },
  { term: "アプリの配信", desc: "iPhone・Androidのアプリで使います。届くまでに使えるようにします。" },
];

// 安心して予約できるように（不良品・発送日・遅れ・カード）
const PROMISES = [
  "届いたものがこわれていた・NFCが読み取れなかったときは、交換するか、代金をお返しします（届いてから7日以内にご連絡ください）。",
  "発送は予約の順です。何番目の予約か・いつまでに発送するかは、予約するときに表示します。",
  "発送が遅れるときは、メールでお知らせします。ご希望の方には、代金を全額お返しします。",
  "カードの番号は決済のStripeだけが受け取ります。REMORIには残りません。",
];

const short = (date: string) => date.replace("2026年", "");

const faq = (status: string) => [
  {
    q: "アプリの中の本は、どうできるのですか？",
    a: "1つの思い出が1ページになり、6つで1冊が完成します。残したい思い出を選ぶことが、埋もれさせないための仕組みです。",
  },
  {
    q: "6つの思い出を残したあとは？",
    a: "アプリの中の本が1冊完成し、次の本が始まります。6つを超えて続けるときの条件は、決まりしだいお知らせします。",
  },
  // AIの天井（10/22 社長「どこまでが天井かっていうのをしっかりユーザーに言っとかないといけない」）。いまの作り：話すのは1つの旅に1回（chat/route.ts・limits.ts）
  {
    q: "REMORIと話せる回数に、上限はありますか？",
    a: "1つの思い出につき、REMORIと話して思い出の動画を作るのは1回です。話している途中は、1つの思い出で1日に40回まで送れます。",
  },
  {
    q: "スマホだけで使えますか？",
    a: "いいえ。REMORI本体と、iPhone・AndroidのREMORIアプリで使います。思い出（動画・話したこと・いまのきみ）は、REMORIの底にさわったときだけ開きます。アプリだけでは開けません。",
  },
  { q: "アプリは必要ですか？", a: "はい。写真を選ぶ・REMORIと話す・動画を見るのは、REMORIのアプリで行います。ウェブでは使えません。" },
  {
    q: "いつ届きますか？",
    a:
      status === "open"
        ? "予約の順に発送します。何番目の予約か・いつまでに発送するかは、このページの「予約の条件と手続き」と、予約のときのメールでお知らせします。"
        : "2026年12月4日に発売します。発送の予定は、発売の前にお知らせします。",
  },
  {
    q: "プレゼントにできますか？",
    a: "できます。届いたREMORIを、そのまま渡してください。受け取った人がアプリにログインして、REMORIの底にさわり、自分のアカウントにつなぎます（渡す前につながないでください）。",
  },
  ...(status === "open"
    ? [{
        q: "キャンセル・返品はできますか？",
        a: `${CANCEL_POLICY.join("")}${POLICY_IS_DRAFT ? "（このきまりは確認中です。受付を始める前に決めます）" : ""}`,
      }]
    : [{ q: "事前登録するとどうなりますか？", a: "発売の日に、メールでお知らせします。" }]),
];

const yen = (n: number) => n.toLocaleString("ja-JP");

// 値段のカードは受付中だけ。利用料と価格に含む回数は、発売前に決まるまで出さない。
function PriceCard({ regular, first, slots, firstLeft }: { regular: number; first: number; slots: number; firstLeft: number | null }) {
  const firstOn = firstLeft === null || firstLeft > 0;
  return (
    <div className="r-price-card">
      <p className="r-price-name">{PRODUCT.name}</p>
      <p className="r-price-main">
        <span className="latin">{yen(regular)}</span>円<small>（税込・送料込み）</small>
      </p>
      {firstOn && (
        <p className="r-price-first">
          予約の受付（{short(PLANNED.opens)}〜{short(PLANNED.closes)}）で、先着{slots}名は
          <strong>
            <span className="latin">{yen(first)}</span>円
          </strong>
          （{yen(regular - first)}円引き）
          {firstLeft !== null && <>・残り{firstLeft}体</>}
        </p>
      )}
    </div>
  );
}

// 迷っている人へ：価格のすぐ下に、紹介ページ（REMORIが生まれるまで）だけを大きく出す（10/22 社長）
function StoryCallout() {
  return (
    <Link href="/story" className="r-story-callout">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/remori/story/walk.webp" alt="" aria-hidden width={560} height={560} />
      <span className="r-story-callout-body">
        <span className="r-story-callout-kicker">迷っている方は、これだけ見てください</span>
        <span className="r-story-callout-title">REMORIが生まれるまで</span>
        <span className="r-story-callout-text">何度もつまずいて、作り直してきた作り手の道のりを、REMORIが話します。さわって見られるページです。</span>
        <span className="r-story-callout-go">見てみる →</span>
      </span>
    </Link>
  );
}

export async function ReserveSite({ source }: { source: string | null }) {
  const config = reservationConfig();
  const status = reservationState(config);
  const offer = status === "open" && config ? await currentOffer(config) : null;
  const price =
    config && offer
      ? { regular: config.regularPrice, first: config.firstPrice, slots: config.firstSlots, firstLeft: offer.firstLeft }
      : null;
  const firstOn = price !== null && price.firstLeft > 0;
  const shipping =
    status === "open" && offer
      ? `${offer.position}番目なら${offer.shipBy}までに発送`
      : "発送の予定は、発売の前にお知らせします。";

  return (
    <div className="r-reserve-page">
      <style>{RESERVE_STYLES}</style>
      <Screen title="" showBook={false}>
        <section className="r-reserve-hero" aria-labelledby="reserve-intro">
          <div className="r-reserve-brand">
            <p className="r-tagline">埋もれる思い出の お守り</p>
            <Logo />
            <h2 id="reserve-intro" className="r-heading">
              REMORIの底にさわると、<span style={{ display: "inline-block" }}>あなたの思い出が開く</span>
            </h2>
          </div>
          <div className="r-reserve-buy">
            {status === "open" && price ? (
              <div className="r-price-card r-reserve-price-summary">
                <p className="r-price-name">{PRODUCT.name}</p>
                <p className="r-price-main">
                  <span className="latin">{yen(price.regular)}</span>円<small>（税込・送料込み）</small>
                </p>
                {firstOn && (
                  <p className="r-price-first">
                    先着{price.slots}名
                    <strong>
                      <span className="latin">{yen(price.first)}</span>円
                    </strong>
                    ・残り{price.firstLeft}体
                  </p>
                )}
              </div>
            ) : (
              <p className="r-reserve-launch">2026年12月4日 発売</p>
            )}
            <div className={`r-reserve-status ${status}`} aria-live="polite">
              {status === "open" && (
                <p className="r-reserve-status-label">
                  予約を受け付けています（{short(PLANNED.closes)} {PLANNED.closesTime}まで）
                </p>
              )}
              {status !== "open" && <p className="r-story-text">いまは、まだ買えません。発売の日に、メールでお知らせします。</p>}
            </div>
            {status === "open" ? (
              <div className="r-reserve-action">
                <ReservationLink />
                <p className="r-caption r-center">{shipping}</p>
              </div>
            ) : (
              <div id="prereg" className="r-reserve-prereg" tabIndex={-1}>
                <p className="r-reserve-step-word">発売の日に、お知らせします</p>
                <PreregisterForm source={source} />
              </div>
            )}
          </div>
        </section>

        <section className="r-lp-section" aria-labelledby="set">
          <h2 id="set" className="r-heading">
            届くもの
          </h2>
          <p className="r-caption">3Dの完成予想（試作前）。写真は試作ができしだい差しかえます</p>
          <div className="r-reserve-product-images">
            <figure>
              {/* 提案書の左のREMORIだけを表示。元の画像を使い、内部の資料・価格は枠の外にする。 */}
              <div className="r-reserve-product-crop">
                <Image
                  unoptimized
                  src="/remori/site/remori-proposal.webp"
                  alt="REMORI本体の3Dの完成予想（試作前）"
                  width={2400}
                  height={1800}
                  sizes="(min-width: 800px) 1040px, 740px"
                />
              </div>
            </figure>
            <figure>
              <Image
                  unoptimized
                src="/remori/site/remori-hand-56.webp"
                alt="手のひらにのせたREMORIの大きさを示す3Dの完成予想（試作前）"
                width={1500}
                height={1200}
                sizes="(min-width: 800px) 480px, 342px"
              />
              <figcaption className="r-caption">手に持った大きさ（3Dの完成予想）</figcaption>
            </figure>
          </div>
          <div className="r-reserve-product-info">
            <p className="r-heading">{PRODUCT.name}</p>
            <p className="r-story-text">高さ約5.6cm</p>
            <dl className="r-legal-table">
              <div>
                <dt>入っているもの</dt>
                <dd>{PRODUCT.contents.join("・")}</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="r-lp-section" aria-labelledby="shipping">
          <h2 id="shipping" className="r-heading">
            発送予定
          </h2>
          <div className="r-reserve-status">
            <p className="r-heading">{shipping}</p>
            {status === "open" && <p className="r-caption">発送の予定です。到着日ではありません。</p>}
          </div>
          {status === "open" && config && config.shipPlan.length > 1 && (
            <p className="r-caption">発送の期限（予約の順）：{shipPlanLines(config.shipPlan).join("／")}</p>
          )}
        </section>

        <section className="r-lp-section" aria-labelledby="about">
          <h2 id="about" className="r-heading">
            REMORIとは
          </h2>
          <p className="r-story-text">思い出（動画・話したこと・いまのきみ）は、REMORIにさわったときだけ開きます。アプリだけでは開けません。</p>
          <h3 className="r-heading">話して、動画になって、自分がわかる。</h3>
          <ol className="r-reserve-flow">
            {FLOW.map((f, i) => (
              <li key={f.word}>
                <span className="r-reserve-flow-no latin" aria-hidden>
                  {i + 1}
                </span>
                <div>
                  <p className="r-reserve-step-word">{f.word}</p>
                  <p className="r-story-text">{f.text}</p>
                </div>
              </li>
            ))}
          </ol>
          {/* 旧アプリ見本2枚は「旅」の文言が画像に焼き込まれているため出さない（依頼1102_02）。 */}
          <details className="r-reserve-more">
            <summary>くわしく</summary>
            <ul className="r-lp-cards">
              <li>{PRODUCT.name}（家に飾るお守り）</li>
              <li>1つの思い出が1ページになり、6つで1冊が完成します。</li>
            </ul>
            <section className="r-lp-section r-reserve-six" aria-labelledby="six">
              <h2 id="six" className="r-heading">
                アプリの中の本
              </h2>
              <p className="r-story-text">スマホには、何千枚も写真がある。撮るのはかんたんで、見返すことはほとんどない。</p>
              <p className="r-story-text">
                1つの思い出が1ページになり、6つで1冊が完成します。残したい思い出を選ぶことが、埋もれさせないための仕組みです。
              </p>
            </section>

            <section className="r-lp-section" aria-labelledby="how">
              <h2 id="how" className="r-heading">
                使い方
              </h2>
              <ol className="r-reserve-steps">
                {STEPS.map((s, i) => (
                  <li key={s.word} style={{ gridTemplateColumns: "1fr" }}>
                    <div>
                      <p className="r-reserve-step-word">
                        {i + 1}. {s.word}
                      </p>
                      <p className="r-story-text">{s.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            <section className="r-lp-section" aria-labelledby="time">
              <h2 id="time" className="r-heading">
                使い始めと、続けたとき
              </h2>
              <ul className="r-lp-cards">
                <li>
                  <strong>使い始め：</strong>残したい出来事があったとき。写真と動画を選んで話すと、そのときのことが1本の動画になってREMORIに結ばれます。
                </li>
                <li>
                  <strong>続けるほど：</strong>
                  2つ目からは、前の思い出とくらべて「今回はこうだったね」が分かります。重ねるほど、自分の変わったところが見えてきます。
                </li>
              </ul>
            </section>

            <section className="r-lp-section" aria-labelledby="spec">
              <h2 id="spec" className="r-heading">
                中身と、使うのに必要なもの
              </h2>
              <div className="r-legal">
                <dl className="r-legal-table">
                  {SPECS.map((r) => (
                    <div key={r.term}>
                      <dt>{r.term}</dt>
                      <dd>{r.desc}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </section>
            <StoryCallout />
            <p className="r-story-text">
              迷ったら、
              <Link href="/story" className="r-text-link">
                REMORIが生まれるまで
              </Link>
              を見てください。
            </p>
          </details>
        </section>

        {status === "open" && price && (
          <section className="r-lp-section" aria-labelledby="price">
            <h2 id="price" className="r-heading">
              価格と先着{price.slots}名
            </h2>
            <PriceCard {...price} />
          </section>
        )}

        <section className="r-lp-section" aria-labelledby="faq">
          <h2 id="faq" className="r-heading">
            よくある質問
          </h2>
          {faq(status).map((f) => (
            <details key={f.q} className="r-lp-faq">
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </section>

        <div className="r-reserve-final">
          {status === "open" ? (
            <>
              <ReservationLink />
              <p className="r-caption r-center">{shipping}</p>
            </>
          ) : (
            <a href="#prereg" className="r-text-link">
              発売の日に、お知らせします（メール登録へ）
            </a>
          )}
        </div>

        {status === "open" && config && offer && (
          <section id="reserve-form" className="r-lp-section" aria-labelledby="reserve-form-title">
            <h2 id="reserve-form-title" className="r-heading">
              予約の条件と手続き
            </h2>
            <ReserveView regularPrice={config.regularPrice} firstSlots={config.firstSlots} offer={offer} embedded />
          </section>
        )}

        {status === "open" && (
          <details className="r-reserve-more">
            <summary>くわしく</summary>
            <section className="r-lp-section" aria-labelledby="promise">
              <h2 id="promise" className="r-heading">
                安心して予約できるように
              </h2>
              <ul className="r-lp-list r-reserve-promise">
                {PROMISES.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </section>
          </details>
        )}
        <SnsLinks label={status === "open" ? undefined : "つくっている様子は、SNSで"} />

        <p className="r-caption r-center r-reserve-links">
          <Link href="/story" className="r-text-link">
            REMORIが生まれるまで
          </Link>
          <Link href="/terms" className="r-text-link">
            利用規約
          </Link>
          <Link href="/legal" className="r-text-link">
            特定商取引法にもとづく表記
          </Link>
          <Link href="/privacy" className="r-text-link">
            個人情報の扱い
          </Link>
          <a href="mailto:remori.official@gmail.com" className="r-text-link">
            お問い合わせ
          </a>
        </p>
      </Screen>
    </div>
  );
}

// 上と下の導線は、同じ条件・同意欄へ移動する。決済は既存のReserveButtonだけが受け持つ。
function ReservationLink() {
  return (
    <a href="#reserve-form" className="r-primary">
      <span>予約する</span>
      <Icon name="arrow" />
    </a>
  );
}

// この依頼の画面だけに適用。色・書体・ボタン・ロゴの素材は既存の共通部品を使う。
const RESERVE_STYLES = `
  .r-reserve-page .r-screen { max-width: 1040px; background: var(--color-background); }
  .r-reserve-page .r-screen::before, .r-reserve-page .r-haze, .r-reserve-page .r-cloud, .r-reserve-page .r-nav { display: none; }
  .r-reserve-page .r-content { padding: 24px; gap: 0; }
  .r-reserve-page .r-lp-section { gap: 16px; margin-top: 36px; padding-top: 28px; border-top: 1px solid var(--color-line); }
  .r-reserve-page .r-reserve-hero { display: grid; gap: 20px; }
  .r-reserve-page .r-reserve-brand { display: grid; gap: 14px; align-content: center; }
  .r-reserve-page .r-tagline { margin: 0; }
  .r-reserve-page .r-logo { width: 190px; margin: 0 auto; }
  .r-reserve-page .r-reserve-brand .r-heading { margin: 0; text-align: center; font-size: 23px; }
  .r-reserve-page .r-reserve-buy, .r-reserve-page .r-reserve-action { display: grid; gap: 12px; }
  .r-reserve-page .r-reserve-buy > .r-reserve-status { padding: 0; border: 0; background: transparent; }
  .r-reserve-page .r-reserve-price-summary { padding: 14px 16px; gap: 6px; }
  .r-reserve-page .r-reserve-launch { margin: 0; padding: 20px 12px; text-align: center; font-size: clamp(24px, 5vw, 32px); line-height: 1.5; color: var(--color-action-red-deep); }
  .r-reserve-page .r-reserve-price-summary .r-price-first { padding: 6px 10px; }
  .r-reserve-page .r-price-main small { display: inline-block; }
  .r-reserve-page .r-reserve-prereg .r-form-card { padding: 14px 16px; }
  .r-reserve-page .r-reserve-prereg > .r-caption { margin-top: 12px; }
  .r-reserve-page #prereg, .r-reserve-page #reserve-form { scroll-margin-top: 24px; }
  .r-reserve-page .r-reserve-product-images { display: grid; gap: 16px; align-items: center; }
  .r-reserve-page figure { margin: 0; }
  .r-reserve-page .r-reserve-product-images img { display: block; width: 100%; height: auto; border-radius: 16px; }
  .r-reserve-page .r-reserve-product-crop { position: relative; overflow: hidden; aspect-ratio: 1; border-radius: 16px; }
  .r-reserve-page .r-reserve-product-crop img { position: absolute; width: 216.216217%; max-width: none; left: -3.153154%; top: -24.324325%; border-radius: 0; }
  .r-reserve-page .r-reserve-product-images figcaption { margin-top: 8px; }
  .r-reserve-page .r-reserve-product-info { display: grid; gap: 8px; }
  .r-reserve-page .r-reserve-more { margin-top: 16px; border-top: 1px solid var(--color-line); }
  .r-reserve-page .r-reserve-more > summary { padding: 12px 4px; cursor: pointer; color: var(--color-action-red-deep); }
  .r-reserve-page .r-reserve-more > p { margin-top: 12px; }
  .r-reserve-page .r-reserve-more > .r-lp-section { margin-top: 16px; padding-top: 16px; }
  .r-reserve-page .r-reserve-final { display: grid; gap: 12px; margin: 32px auto 0; width: 100%; max-width: 480px; text-align: center; }
  .r-reserve-page .r-reserve-final > a { min-height: 44px; }
  .r-reserve-page #reserve-form { gap: 20px; }
  .r-reserve-page .r-sns { margin-top: 28px; }
  @media (min-width: 800px) {
    .r-reserve-page .r-content { padding: 48px; }
    .r-reserve-page .r-reserve-hero { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 48px; align-items: center; }
    .r-reserve-page .r-logo { width: 250px; }
    .r-reserve-page .r-reserve-brand { gap: 24px; }
    .r-reserve-page .r-reserve-product-images { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; }
    .r-reserve-page .r-reserve-flow { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .r-reserve-page .r-reserve-flow li { grid-template-columns: 1fr; }
    .r-reserve-page .r-lp-section { margin-top: 48px; padding-top: 36px; }
  }
`;
