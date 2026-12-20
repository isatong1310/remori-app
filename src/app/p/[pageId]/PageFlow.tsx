"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Companions, MemoryStatus, TripMode } from "@/lib/trip";
import type { ChatItem } from "@/lib/chat";
import { callApi } from "./api";
import { RegisterForm } from "./RegisterForm";
import { CollectStep } from "./CollectStep";
import { CookingStep, TalkLog } from "./CookingStep";
import { BindStep } from "./BindStep";
import { ErrorLine, FooterNote, Hero, Icon, Pouch, Primary, Screen, StepThread, TextButton, dotDate } from "@/components/remori/ui";

export type MemoryView = {
  title: string | null;
  start_date: string | null;
  end_date: string | null;
  mode: TripMode | null;
  companions: Companions | null;
  companions_note: string | null;
  place_name: string | null;
  place_lat: number | null;
  place_lng: number | null;
  status: MemoryStatus;
};

export type MediaItem = {
  id: string;
  kind: "photo" | "video";
  url: string;
  takenAt: string | null;
  durationSec: number | null;
};

export type VideoView = { status: string; url: string | null } | null;

export const pageLabelOf = (position: number | null) => (position ? `${String(position).padStart(2, "0")}ページ` : "旅のページ");

export function PageFlow({
  pageId,
  pagePosition,
  remoriName,
  memory,
  media,
  chat,
  video,
  quote = null,
}: {
  pageId: string;
  pagePosition: number | null;
  remoriName: string;
  memory: MemoryView | null;
  media: MediaItem[];
  chat: ChatItem[];
  video: VideoView;
  quote?: string | null;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const pageLabel = pageLabelOf(pagePosition);

  if (!memory || editing) {
    return (
      <RegisterForm
        pageId={pageId}
        pageLabel={pageLabel}
        initial={memory}
        onCancel={memory ? () => setEditing(false) : undefined}
        onDone={() => {
          setEditing(false);
          router.refresh();
        }}
      />
    );
  }

  switch (memory.status) {
    case "registered":
      return <WaitingForTrip pageId={pageId} memory={memory} onEdit={() => setEditing(true)} />;
    case "collecting":
      return <CollectStep pageId={pageId} memory={memory} media={media} onEdit={() => setEditing(true)} />;
    case "cooking":
      return <CookingStep pageId={pageId} memory={memory} media={media} initialItems={chat} remoriName={remoriName} />;
    case "served":
      return (
        <MeetAgain pageId={pageId} memory={memory} video={video} quote={quote} poster={media.find((m) => m.kind === "photo")?.url}>
          <TalkLog items={chat} media={media} name={remoriName} />
        </MeetAgain>
      );
    default:
      if (video?.status === "done" && video.url) {
        return (
          <BindStep pageId={pageId} pageLabel={pageLabel} memory={memory} video={video} poster={media.find((m) => m.kind === "photo")?.url}>
            <TalkLog items={chat} media={media} name={remoriName} />
          </BindStep>
        );
      }
      return (
        <VideoMaking memory={memory} failed={video?.status === "failed"}>
          <TalkLog items={chat} media={media} name={remoriName} />
        </VideoMaking>
      );
  }
}

export const tripTitle = (memory: MemoryView) => memory.title ?? `${memory.place_name ?? ""}の旅`;

// 旅行前に登録したページ：帰ってきたら写真を選ぶ
export function WaitingForTrip({ pageId, memory, onEdit }: { pageId: string; memory: MemoryView; onEdit: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function back() {
    setBusy(true);
    setError(null);
    try {
      await callApi(`/api/p/${pageId}/status`, "POST", { to: "collecting" });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Screen
      title={tripTitle(memory)}
      subtitle={<span className="latin">{dotDate(memory.start_date)}</span>}
      footer={
        <>
          <Primary onClick={back} disabled={busy} busy={busy}>
            旅から、帰ってきたよ
          </Primary>
          <FooterNote>
            <TextButton onClick={onEdit}>旅の情報を直す</TextButton>
          </FooterNote>
        </>
      }
    >
      <h1 className="r-heading">
        楽しんできてね。
        <br />
        帰ったら、話を聞かせて。
      </h1>
      <Hero mood="happy" />
      <Pouch>
        <p>
          帰ってきたら、アプリでこの旅を開いてね。
          <br />
          残したい写真を選んで、話そう。
        </p>
      </Pouch>
      {error && <ErrorLine>{error}</ErrorLine>}
    </Screen>
  );
}

// 動画をつくる（画面19）。動画のジョブはサーバーで続くので、閉じても大丈夫。
export function VideoMaking({ memory, failed, children }: { memory: MemoryView; failed: boolean; children?: React.ReactNode }) {
  const router = useRouter();
  return (
    <Screen
      title={tripTitle(memory)}
      subtitle="思い出の動画"
      footer={
        <>
          <Primary onClick={() => router.refresh()}>{failed ? "もう一度、確かめる" : "できたか、確かめる"}</Primary>
          <FooterNote>完成まで、少し待っていてね。</FooterNote>
        </>
      }
    >
      <StepThread current="結ぶ" />
      <h1 className="r-heading">
        この旅の動画を、
        <br />
        つくっているよ。
      </h1>
      <Hero mood="cherish" />
      <Pouch>
        {failed ? (
          <p>
            動画にできなかったみたい。
            <br />
            少ししてから、もう一度確かめてね。
          </p>
        ) : (
          <p>
            話してくれたことから、
            <br />
            動画に入れる言葉を選んだよ。
          </p>
        )}
        <div className="r-status-list">
          <div className="r-status-line">
            <Icon name="check" />
            選んだ写真を並べたよ
          </div>
          <div className="r-status-line">
            <Icon name="clock" />
            動画をつくっているよ
          </div>
        </div>
      </Pouch>
      <p className="r-caption r-center">
        この画面を閉じても、大丈夫。
        <br />
        できあがったら、REMORIの底にさわって見てね。
      </p>
      {children}
    </Screen>
  );
}

// また出会う（画面23）：変化を決めつけず、いまの気持ちを1問だけ聞く
export function MeetAgain({
  pageId,
  memory,
  video,
  quote,
  poster,
  children,
}: {
  pageId: string;
  memory: MemoryView;
  video: VideoView;
  quote?: string | null;
  poster?: string;
  children?: React.ReactNode;
}) {
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await callApi(`/api/p/${pageId}/revisit`, "POST", { answer: answer.trim() });
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      title={tripTitle(memory)}
      subtitle="また出会う"
      footer={
        done ? undefined : (
          <>
            <Primary onClick={send} disabled={busy || answer.trim() === ""} busy={busy}>
              今の気持ちを、話す
            </Primary>
            <FooterNote>いまは話さず、本に戻っても大丈夫。</FooterNote>
          </>
        )
      }
    >
      <h1 className="r-heading">
        おかえり。
        <br />
        この旅を、もう一度。
      </h1>
      <p className="r-lead r-muted">
        <span className="latin">{dotDate(memory.start_date)}</span>、{memory.place_name}での旅。
      </p>
      <div className="r-video portrait">
        {video?.url ? (
          <video src={video.url} controls playsInline preload="metadata" poster={poster} />
        ) : poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster} alt="" />
        ) : null}
      </div>
      <Hero mood="remember" size="small" />
      <Pouch>
        {done ? (
          <p>
            聞かせてくれて、ありがとう。
            <br />
            次の旅を話すとき、この答えも思い出すね。
          </p>
        ) : (
          <>
            {/* あのときの本人の言葉を添えて、いまと比べられるようにする（Codexの見直し 1013_02） */}
            {quote ? (
              <p className="r-caption">あのとき、「{quote}」と話していたね。</p>
            ) : (
              <p className="r-caption">ぼくから、ひとつだけ。</p>
            )}
            <p style={{ fontSize: 18 }}>今見返して、どう？</p>
          </>
        )}
      </Pouch>
      {!done && (
        <div>
          <label className="r-label" htmlFor="now-feeling">
            いまの気持ち
          </label>
          <textarea
            id="now-feeling"
            className="r-field"
            rows={3}
            maxLength={500}
            placeholder="思いついたことを、ひとこと。"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
          />
        </div>
      )}
      {error && <ErrorLine>{error}</ErrorLine>}
      {children}
    </Screen>
  );
}
