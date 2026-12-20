"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import exifr from "exifr";
import { MEDIA_LIMITS, MEDIA_TYPES } from "@/lib/trip";
import { pickTakenAt, videoCreatedAt } from "@/lib/media-time";
import { callApi } from "./api";
import { tripTitle, type MediaItem, type MemoryView } from "./PageFlow";
import { ErrorLine, FooterNote, Hero, Icon, Primary, Screen, StepThread, TextButton, dotDate } from "@/components/remori/ui";

type Prepared = {
  file: File;
  kind: "photo" | "video";
  takenAt: string | null;
  durationSec: number | null;
};

async function photoTakenAt(file: File): Promise<Date | null> {
  try {
    const data = await exifr.parse(file, { pick: ["DateTimeOriginal", "CreateDate"] });
    const date = data?.DateTimeOriginal ?? data?.CreateDate;
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
  } catch {
    return null;
  }
}

type Trip = { startDate: string | null; endDate: string | null };
// 撮った日時：写真はEXIF、動画は作成日時。無ければファイルの更新日時（旅の期間に入るときだけ）。
const takenAtOf = (file: File, read: Date | null, trip: Trip) =>
  pickTakenAt([{ date: read, trusted: true }, { date: file.lastModified ? new Date(file.lastModified) : null, trusted: false }], trip.startDate, trip.endDate);

function videoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    const finish = (duration: number | null) => {
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(duration);
    };
    const timer = setTimeout(() => finish(null), 15_000);
    video.onloadedmetadata = () => finish(Number.isFinite(video.duration) ? video.duration : null);
    video.onerror = () => finish(null);
    video.src = url;
  });
}

async function prepare(file: File, trip: Trip): Promise<Prepared | string> {
  const kind = MEDIA_TYPES[file.type]?.kind;
  if (!kind) return "これは開けなかったよ。別の写真や動画で試してみてね。";
  if (file.size > MEDIA_LIMITS.maxFileBytes) return "送れなかったので、動画は写真アプリで少し短くして、写真は別のものを選んでね。";
  if (kind === "photo") return { file, kind, takenAt: takenAtOf(file, await photoTakenAt(file), trip), durationSec: null };

  const durationSec = await videoDuration(file);
  if (durationSec === null || durationSec <= 0) return "これは開けなかったよ。別の写真や動画で試してみてね。";
  if (durationSec > MEDIA_LIMITS.maxVideoSeconds) {
    return `少し長いみたい。${MEDIA_LIMITS.maxVideoSeconds}秒以内の動画を選んでね。`;
  }
  return { file, kind, takenAt: takenAtOf(file, await videoCreatedAt(file), trip), durationSec };
}

async function uploadToSignedUrl(signedUrl: string, file: File) {
  const body = new FormData();
  body.append("cacheControl", "3600");
  body.append("", file);
  const response = await fetch(signedUrl, { method: "PUT", body }).catch(() => null);
  if (!response?.ok) throw new Error("写真を、開けなかったみたい。電波のあるところで、もう一度選んでみよう。");
}


const formatDuration = (sec: number | null) => (sec == null ? "" : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`);

function MediaThumb({ item }: { item: MediaItem }) {
  return item.kind === "photo" ? (
    // 署名付きURLは毎回変わるので next/image の最適化は使わない
    // eslint-disable-next-line @next/next/no-img-element
    <img src={item.url} alt="" />
  ) : (
    <video src={`${item.url}#t=0.1`} muted playsInline preload="metadata" />
  );
}

// 写真・動画を選ぶ（画面13）→ 話す。撮った順に並べ、順番がちがうものはさわって動かせる。
// 「SNSに載せたもの」の印（画面14）は、会話の判断材料になっていなかったのでやめた（社長 10/15「判断材料になってないのであればいらない」）。
export function CollectStep({
  pageId,
  memory,
  media,
  onEdit,
}: {
  pageId: string;
  memory: MemoryView;
  media: MediaItem[];
  onEdit: () => void;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [messages, setMessages] = useState<string[]>([]);
  const [working, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const busy = working || refreshing;
  const acting = useRef(false);
  const refresh = () => startRefresh(() => router.refresh());

  async function addFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0 || busy || acting.current) return;
    acting.current = true;
    setBusy(true);
    setMessages([]);
    const problems: string[] = [];
    let registrationAttempted = false;
    try {
      const picked = Array.from(fileList);
      const photos = media.filter((item) => item.kind === "photo").length + picked.filter((file) => MEDIA_TYPES[file.type]?.kind === "photo").length;
      const videos = media.filter((item) => item.kind === "video").length + picked.filter((file) => MEDIA_TYPES[file.type]?.kind === "video").length;
      if (photos + videos > MEDIA_LIMITS.maxItems) throw new Error(`写真と動画は、あわせて${MEDIA_LIMITS.maxItems}までだよ`);
      if (videos > MEDIA_LIMITS.maxVideos) throw new Error(`動画は${MEDIA_LIMITS.maxVideos}本までだよ`);
      const prepared: Prepared[] = [];
      const trip = { startDate: memory.start_date, endDate: memory.end_date };
      for (const file of picked) {
        const result = await prepare(file, trip);
        if (typeof result === "string") problems.push(result);
        else prepared.push(result);
      }
      if (prepared.length === 0) return;

      const { uploads } = await callApi<{ uploads: { path: string; signedUrl: string }[] }>(
        `/api/p/${pageId}/uploads`,
        "POST",
        { files: prepared.map((p) => ({ kind: p.kind, contentType: p.file.type, size: p.file.size })) },
      );

      setProgress({ done: 0, total: prepared.length });
      for (let i = 0; i < prepared.length; i++) {
        await uploadToSignedUrl(uploads[i].signedUrl, prepared[i].file);
        registrationAttempted = true;
        // 途中で次のファイルが失敗しても、届いた写真は選択済みとして残す。
        await callApi(`/api/p/${pageId}/media`, "POST", { items: [{
          path: uploads[i].path,
          kind: prepared[i].kind,
          takenAt: prepared[i].takenAt,
          durationSec: prepared[i].durationSec,
        }] });
        setProgress({ done: i + 1, total: prepared.length });
      }
    } catch (e) {
      problems.push((e as Error).message);
    } finally {
      if (registrationAttempted) refresh();
      acting.current = false;
      setMessages([...new Set(problems)]);
      setProgress(null);
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  // 選んだ1つを、前・後ろへ1つ動かす（並び全体を送って、その順番で固定する）
  async function move(item: MediaItem, step: -1 | 1) {
    if (busy || acting.current) return;
    const from = media.findIndex((m) => m.id === item.id);
    const to = from + step;
    if (from < 0 || to < 0 || to >= media.length) return;
    const order = media.map((m) => m.id);
    [order[from], order[to]] = [order[to], order[from]];
    acting.current = true;
    setBusy(true);
    try {
      await callApi(`/api/p/${pageId}/media`, "PATCH", { order });
    } catch (e) {
      setMessages([(e as Error).message]);
    } finally {
      refresh();
      acting.current = false;
      setBusy(false);
    }
  }

  async function remove(item: MediaItem) {
    if (busy || acting.current) return;
    acting.current = true;
    setBusy(true);
    try {
      await callApi(`/api/p/${pageId}/media`, "DELETE", { id: item.id });
    } catch (e) {
      setMessages([(e as Error).message]);
    } finally {
      refresh();
      acting.current = false;
      setBusy(false);
    }
  }

  async function startTalking() {
    if (busy || acting.current) return;
    acting.current = true;
    setBusy(true);
    try {
      await callApi(`/api/p/${pageId}/status`, "POST", { to: "cooking" });
      router.refresh();
    } catch (e) {
      setMessages([(e as Error).message]);
      acting.current = false;
      setBusy(false);
    }
  }

  const title = tripTitle(memory);

  return (
    <Screen
      title={title}
      subtitle={<span className="latin">{dotDate(memory.start_date)}</span>}
      footer={
        <>
          <Primary onClick={startTalking} disabled={busy || media.length === 0}>
            {media.length === 0 ? (
              "写真・動画を選んでね"
            ) : (
              <>
                選んだ <span className="latin">{media.length}</span> つで、<span className="latin">REMORI</span> と話す
              </>
            )}
          </Primary>
          <FooterNote>選んだものだけを使うよ。</FooterNote>
        </>
      }
    >
      <StepThread current="選ぶ" />
      <h1 className="r-heading">
        この旅から、
        <br />
        残したい写真・動画は？
      </h1>
      <p className="r-caption">きれいに撮れたかより、きみの気持ちで。</p>
      {media.length > 0 && (
        <div className="r-photos">
          {media.map((item, i) => (
            <div key={item.id} className="r-photo-cell" data-selected={selected === item.id || undefined}>
              <button type="button" className="r-photo-select" onClick={() => setSelected(selected === item.id ? null : item.id)} disabled={busy} aria-label={`${i + 1}番目を動かす`}>
                <MediaThumb item={item} />
              </button>
              <span className="r-check-dot">{i + 1}</span>
              {!item.takenAt && <span className="r-no-time">日時なし</span>}
              {item.kind === "video" && item.durationSec != null && <span className="r-duration">{formatDuration(item.durationSec)}</span>}
              {selected === item.id && (
                <div className="r-move">
                  <button type="button" onClick={() => move(item, -1)} disabled={busy || i === 0}>
                    前へ
                  </button>
                  <button type="button" onClick={() => move(item, 1)} disabled={busy || i === media.length - 1}>
                    後ろへ
                  </button>
                </div>
              )}
              <button type="button" className="r-remove" onClick={() => remove(item)} disabled={busy} aria-label={`${i + 1}番目を外す`}>
                <span>
                  <Icon name="close" />
                </span>
              </button>
            </div>
          ))}
        </div>
      )}
      {media.length === 0 && <Hero mood="nod" size="small" />}
      <input ref={inputRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />
      <button type="button" className="r-secondary" onClick={() => inputRef.current?.click()} disabled={busy}>
        {progress ? `選んだ写真を、ひらいているよ… ${progress.done}/${progress.total}` : busy ? "選んだ写真を、ひらいているよ…" : "写真・動画をひらく"}
        {!busy && <Icon name="plus" />}
      </button>
      <p className="r-caption r-center">
        {media.length === 0 ? "忘れたくない写真・動画を、ひとつ選んでね。" : "撮った順に並べたよ。順番がちがうものは、さわって動かしてね。"}
        <br />
        写真と動画あわせて{MEDIA_LIMITS.maxItems}まで（動画は{MEDIA_LIMITS.maxVideos}本・1本{MEDIA_LIMITS.maxVideoSeconds}秒まで）。
      </p>
      {messages.map((m) => (
        <ErrorLine key={m}>{m}</ErrorLine>
      ))}
      <p className="r-center">
        <TextButton onClick={onEdit} disabled={busy}>
          旅の情報を直す
        </TextButton>
      </p>
    </Screen>
  );
}
