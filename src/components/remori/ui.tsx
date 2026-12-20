// REMORI A-2 の共通部品（AppShell・Nav・主ボタン・お守り袋・段階表示・REMORI）。
// 見た目の元は design/from-chatgpt/app-ui-a2/（spec.md・preview/app.css）。飾りのSVGに文字は入れず、文字はDOMで重ねる。

import Link from "next/link";
import { Mascot } from "./Mascot";

export type RemoriMood = "normal" | "happy" | "nod" | "think" | "remember" | "cherish" | "book" | "offer";

const MOOD_ALT: Record<RemoriMood, string> = {
  normal: "REMORI",
  happy: "うれしそうなREMORI",
  nod: "うなずいて聞いているREMORI",
  think: "考えているREMORI",
  remember: "思い出しているREMORI",
  cherish: "大切に抱えているREMORI",
  book: "本を抱えたREMORI",
  offer: "本を少し差し出すREMORI",
};

export function Icon({ name, className }: { name: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/remori/icons/${name}.svg`} alt="" aria-hidden className={`r-icon ${className ?? ""}`} />;
}

export function Knot({ className, style }: { className?: string; style?: React.CSSProperties }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/remori/ornaments/red-knot.svg" alt="" aria-hidden className={`r-knot ${className ?? ""}`} style={style} />;
}

export function Screen({
  title,
  subtitle,
  back,
  onBack,
  showBook = true,
  footer,
  children,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  back?: string;
  onBack?: () => void;
  showBook?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="r-screen">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/remori/patterns/kasumi.svg" alt="" aria-hidden className="r-haze" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/remori/patterns/kumo.svg" alt="" aria-hidden className="r-cloud" />
      <nav className="r-nav" aria-label="画面ナビゲーション">
        {onBack ? (
          <button type="button" className="r-icon-button" onClick={onBack} aria-label="戻る">
            <Icon name="back" />
          </button>
        ) : back ? (
          <Link href={back} className="r-icon-button" aria-label="戻る">
            <Icon name="back" />
          </Link>
        ) : (
          <span />
        )}
        <div className="r-nav-title">
          {title}
          {subtitle && <span className="r-nav-sub">{subtitle}</span>}
        </div>
        {showBook ? (
          <Link href="/home" className="r-icon-button" aria-label="本棚">
            <Icon name="book" />
          </Link>
        ) : (
          <span />
        )}
      </nav>
      <main className="r-content r-enter">{children}</main>
      {footer && <div className="r-footer">{footer}</div>}
    </div>
  );
}

export function Hero({ mood, size, knot = true }: { mood: RemoriMood; size?: "small" | "tiny"; knot?: boolean }) {
  return (
    <div className={`r-hero ${size ?? ""}`}>
      <div className="r-halo" />
      {knot && <Knot />}
      {/* 表情が変わるたび（画面が変わるたび）に、その表情の小さな動きを1回だけする。タップすると小さく跳ねる */}
      <Mascot key={mood} mood={mood} alt={MOOD_ALT[mood]} />
    </div>
  );
}

// テキストロゴ（赤い蝶々結び）。最初の画面だけで使う
export function Logo() {
  return (
    <h1 className="r-logo">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/remori/brand/logo.webp" alt="REMORI リモリ" width={720} height={309} />
    </h1>
  );
}

export function Pouch({ children, knot = true, className }: { children: React.ReactNode; knot?: boolean; className?: string }) {
  return (
    <div className={`r-pouch ${className ?? ""}`}>
      {knot && <Knot />}
      {children}
    </div>
  );
}

// 画面内の目次から、手元にある本の巻とページへ案内する。
export function BookTouchNote({ bookLabel, position, children }: { bookLabel: string; position: number; children?: React.ReactNode }) {
  return (
    <div className="r-book-touch">
      <p>手元の本の<strong>{bookLabel}・{position}ページ目</strong>に、スマホをタッチしてね。</p>
      {children && <p className="r-book-touch-detail">{children}</p>}
    </div>
  );
}

export function Primary({
  children,
  arrow = true,
  busy,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { arrow?: boolean; busy?: boolean }) {
  return (
    <button type="button" {...props} aria-busy={busy || undefined} className={`r-primary ${props.className ?? ""}`}>
      <span>{children}</span>
      {arrow && <Icon name="arrow" />}
    </button>
  );
}

export function Secondary(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...props} className={`r-secondary ${props.className ?? ""}`} />;
}

export function TextButton(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...props} className={`r-text-button ${props.className ?? ""}`} />;
}

export function FooterNote({ children }: { children: React.ReactNode }) {
  return <p className="r-footer-note">{children}</p>;
}

export function ErrorLine({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="r-error">
      {children}
    </p>
  );
}

const STEPS = ["選ぶ", "話す", "結ぶ"] as const;

// 選ぶ — 話す — 結ぶ
export function StepThread({ current }: { current: (typeof STEPS)[number] }) {
  return (
    <div className="r-stepper" aria-label={`現在の段階：${current}`}>
      {STEPS.map((step, i) => (
        <span key={step} style={{ display: "contents" }}>
          {i > 0 && <i aria-hidden />}
          <span className={step === current ? "active" : ""}>
            {step}
            {step === current && <Knot />}
          </span>
        </span>
      ))}
    </div>
  );
}

const REG_STEPS = ["日付", "誰と", "場所", "名前"] as const;

export function RegSteps({ current }: { current: number }) {
  return (
    <div className="r-regsteps" aria-label={`旅の登録 ${current + 1}/4`}>
      {REG_STEPS.map((step, i) => (
        <span key={step} style={{ display: "contents" }}>
          {i > 0 && <i aria-hidden />}
          <span className={i === current ? "active" : ""}>{step}</span>
        </span>
      ))}
    </div>
  );
}

// 「2026-09-14」→「2026.09.14」
export function dotDate(date: string | null | undefined) {
  return date ? date.replaceAll("-", ".") : "";
}
