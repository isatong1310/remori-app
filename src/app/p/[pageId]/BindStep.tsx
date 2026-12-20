"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { BindResult } from "@/app/api/p/[pageId]/bind/route";
import { callApi } from "./api";
import { tripTitle, type MemoryView, type VideoView } from "./PageFlow";
import { ErrorLine, FooterNote, Hero, Knot, Pouch, Primary, Screen, StepThread, dotDate } from "@/components/remori/ui";

const TIE_MS = 660; // 結びの演出（280+240+140ms）

function TripVideo({ video, poster, title }: { video: VideoView; poster?: string; title: string }) {
  return (
    <div className="r-video portrait">
      {video?.url ? (
        <video src={video.url} controls playsInline preload="metadata" poster={poster} aria-label={`${title}の思い出の動画`} />
      ) : poster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={poster} alt="" />
      ) : null}
    </div>
  );
}

// 動画ができた → ページに結ぶ（画面20）→ 結ばれた（21）→ 3つ目（22）・6つ目（24）のお祝い。
export function BindStep({
  pageId,
  pageLabel,
  memory,
  video,
  poster,
  initialStep = "ready",
  initialResult = null,
  children,
}: {
  pageId: string;
  pageLabel: string;
  memory: MemoryView;
  video: VideoView;
  poster?: string;
  initialStep?: "ready" | "bound" | "three" | "complete";
  initialResult?: BindResult | null;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [step, setStep] = useState<"ready" | "bound" | "three" | "complete">(initialStep);
  const [tying, setTying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BindResult | null>(initialResult);
  const [error, setError] = useState<string | null>(null);
  const title = tripTitle(memory);

  async function bind() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const data = await callApi<BindResult>(`/api/p/${pageId}/bind`, "POST", {});
      setResult(data);
      setTying(true);
      setTimeout(() => setStep("bound"), TIE_MS);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  function next() {
    if (result?.firstTime && result.count === 3) return setStep("three");
    if (result?.firstTime && result.count === 6) return setStep("complete");
    // ウェブのホームは、REMORIの底にさわって開く。
    // 少し前にタッチしていれば結んだページを開いて見せ、そうでなければ底へのタッチを案内する。
    router.push(`/home?page=${pageId}`);
  }

  if (step === "three" && result) {
    const lastThree = result.trips.slice(-3);
    return (
      <Screen
        title="旅の本"
        footer={
          <>
            <Primary onClick={() => router.refresh()}>{memory.place_name ? `${memory.place_name}の旅と、また出会う` : "この旅と、また出会う"}</Primary>
            <FooterNote>次に会うときは、どんな気持ちかな。</FooterNote>
          </>
        }
      >
        <h1 className="r-heading">
          3つの旅が、
          <br />
          本にそろったね。
        </h1>
        <p className="r-lead r-muted">結んだ、3つの旅。</p>
        <div className="r-trip-cards" id="three-pages">
          {lastThree.map((t) => (
            <figure key={t.pageId} className="r-trip-card">
              {t.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={t.photo} alt="" />
              ) : (
                <span className="r-trip-card-empty" />
              )}
              <figcaption>{t.placeName ?? t.title}</figcaption>
            </figure>
          ))}
        </div>
        <Hero mood="book" size="small" />
        <Pouch>
          <p>
            REMORIの底にさわれば、
            <br />
            どの旅にも、また会えるよ。
          </p>
        </Pouch>
      </Screen>
    );
  }

  if (step === "complete" && result) {
    return (
      <Screen
        title="旅の本"
        footer={
          <>
            <Primary onClick={() => router.push("/home")}>本棚を見る</Primary>
            <FooterNote>次の本も、同じ場所に並ぶよ。</FooterNote>
          </>
        }
      >
        <h1 className="r-heading">
          6つの旅で、
          <br />
          1冊が完成したよ。
        </h1>
        <p className="r-seal">結び終わり</p>
        <Hero mood="book" size="small" />
        <div className="r-trip-cards six">
          {result.trips.map((t) => (
            <figure key={t.pageId} className="r-trip-card">
              {t.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={t.photo} alt="" />
              ) : (
                <span className="r-trip-card-empty" />
              )}
              <figcaption>{t.placeName ?? t.title}</figcaption>
            </figure>
          ))}
        </div>
        <Pouch>
          <p>
            REMORIの底にさわれば、
            <br />
            どの旅も、また開けるよ。
          </p>
        </Pouch>
      </Screen>
    );
  }

  if (step === "bound") {
    return (
      <Screen
        title="旅の本"
        subtitle={pageLabel}
        footer={
          <>
            <Primary onClick={next}>{result?.firstTime && (result.count === 3 || result.count === 6) ? "結んだ旅を見る" : "本棚を見る"}</Primary>
            <FooterNote>また会いたくなったら、REMORIの底にさわってね。</FooterNote>
          </>
        }
      >
        <h1 className="r-heading r-heading-compact">
          結んだよ。
          <br />
          また、このページで会おう。
        </h1>
        <p className="r-seal">結びました</p>
        <Hero mood="happy" size="small" />
        <TripVideo video={video} poster={poster} title={title} />
        <p className="r-center">
          {title}
          <br />
          <span className="latin r-caption">{dotDate(memory.start_date)}</span>
        </p>
      </Screen>
    );
  }

  return (
    <Screen
      title={title}
      subtitle={pageLabel}
      footer={
        <>
          <Primary onClick={bind} disabled={busy} busy={busy}>
            このページに、結ぶ
          </Primary>
          <FooterNote>結ぶ前に、動画を見られるよ。</FooterNote>
        </>
      }
    >
      <StepThread current="結ぶ" />
      <h1 className="r-heading">
        できたよ。
        <br />
        最後に、ページに結ぼう。
      </h1>
      <TripVideo video={video} poster={poster} title={title} />
      <div className={`r-tie ${tying ? "tying" : ""}`} aria-hidden>
        <span className="r-tie-cord left" />
        <Knot className="r-tie-knot" />
        <span className="r-tie-cord right" />
      </div>
      <Hero mood="cherish" size="small" />
      <Pouch>
        <p>
          もう一度見て、よかったら。
          <br />
          きみの本に、結ぼう。
        </p>
      </Pouch>
      {error && <ErrorLine>{error}</ErrorLine>}
      {children}
    </Screen>
  );
}
