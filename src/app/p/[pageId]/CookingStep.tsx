"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ChatItem } from "@/lib/chat";
import { tripTitle, type MediaItem, type MemoryView } from "./PageFlow";
import { ErrorLine, FooterNote, Hero, Icon, Pouch, Screen, StepThread, dotDate } from "@/components/remori/ui";

// REMORIと話す（画面15・16）→ この旅のあなた（画面17）→ あなたの言葉で（画面18）。
// 内部の名前（cooking）は旧版の名残。画面の言葉はREMORIの世界観で。

type Reaction = "yes" | "partly" | "no";
type ChatRequest =
  | { kind: "start" }
  | { kind: "message"; text: string }
  | { kind: "reaction"; insightId: string; reaction: Reaction; words?: string };

const REACTION_LABELS: Record<Reaction, string> = { yes: "合ってる", partly: "ちょっと違う", no: "違う" };
const PHOTO_TOKEN = /\[\[photo:(\d+)\]\]/;
const PICK_TOKEN = "[[pick]]";
const SLOW_MS = 15_000;

function RemoriSays({ text, media, name }: { text: string; media: MediaItem[]; name: string }) {
  const match = text.match(PHOTO_TOKEN);
  const photo = match ? media[Number(match[1]) - 1] : undefined;
  // 流れてくる途中の「[[pho」のような書きかけも隠す
  const clean = text.replace(/\[\[(?:photo:\d+|pick|choices:[^\]]*)\]\]/g, "").replace(/\[\[[^\]]*\]?$/, "").trim();
  return (
    <Pouch className="r-msg-remori">
      <div className="r-msg-label">
        <span className="latin">{name}</span>
      </div>
      {photo && (
        <div className="r-msg-photo">
          <MediaThumb item={photo} />
        </div>
      )}
      <p>{clean}</p>
    </Pouch>
  );
}

// 写真をさわって選んだときは、言葉の代わりにその写真を出す
function MeSays({ text, media }: { text: string; media: MediaItem[] }) {
  const match = text.match(PHOTO_TOKEN);
  const photo = match ? media[Number(match[1]) - 1] : undefined;
  const words = text.replace(/\[\[photo:\d+\]\]/g, "").trim();
  return (
    <div className="r-msg-me">
      <div style={{ flex: 1 }}>
        <div className="r-msg-label">あなた</div>
        {photo && (
          <div className="r-msg-photo r-msg-photo-me">
            <MediaThumb item={photo} />
          </div>
        )}
        {words && <p>{words}</p>}
      </div>
    </div>
  );
}

function MediaThumb({ item }: { item: MediaItem }) {
  return item.kind === "photo" ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={item.url} alt="" />
  ) : (
    <video src={`${item.url}#t=0.1`} muted playsInline preload="metadata" />
  );
}

// REMORIが「どの写真？」と聞いたとき、言葉で説明しなくていいように、選んだ写真を並べてさわって答える（社長 10/15）
function PhotoPicker({ media, disabled, onPick }: { media: MediaItem[]; disabled: boolean; onPick: (index: number) => void }) {
  return (
    <div className="r-pick" role="group" aria-label="写真をさわって選ぶ">
      <p className="r-caption">さわって選んでね</p>
      <div className="r-pick-grid">
        {media.map((item, i) => (
          <button key={item.id} type="button" className="r-pick-cell" disabled={disabled} onClick={() => onPick(i + 1)} aria-label={`${i + 1}番目の${item.kind === "photo" ? "写真" : "動画"}`}>
            <MediaThumb item={item} />
          </button>
        ))}
      </div>
    </div>
  );
}

function Thinking({ name, slow }: { name: string; slow: boolean }) {
  return (
    <Pouch className="r-msg-remori">
      <div className="r-msg-label">
        <span className="latin">{name}</span>
        <i aria-hidden />
        {slow ? "もう少し、考えてるよ。" : "きみの話を、たどってるよ。"}
      </div>
      <div className="r-thinking" role="status" aria-label="REMORIが考えています">
        <i />
        <i />
        <i />
      </div>
    </Pouch>
  );
}

// 結ぶまで、あとどのくらいか（社長 10/15「後どのくらいで結ばれる、会話が終わるのか見えるといいかも」）。
// 「この旅のあなた」はだいたい10往復で出る（11往復で促し、13往復で必ず出す合図：turn.ts）。そのあと答えて結ぶ。
const EXPECTED_REPLIES = 10;
export function TalkProgress({ items, finished = false }: { items: ChatItem[]; finished?: boolean }) {
  const replies = items.filter((i) => i.kind === "me").length;
  const insight = items.find((i): i is Extract<ChatItem, { kind: "insight" }> => i.kind === "insight");
  const ratio = finished ? 1 : !insight ? Math.min(0.85, replies / (EXPECTED_REPLIES + 1)) : insight.reaction === null ? 0.9 : 0.97;
  const stage = finished ? "bound" : !insight ? "approach" : insight.reaction === null ? "cross" : "loop";
  const reach = stage === "approach" ? 0.08 + ratio * 0.92 : 1;
  const loop = stage === "loop" || stage === "bound";
  // red-knot.svg / thread-divider.svg と同じ細い曲線。動画の BindingThread と同じ順に結ぶ。
  // 状態の計算と描画をこの部品に閉じ、iPhone版にも移せるようにする。
  const knot = "M40 25C24-4 2 9 17 27c7 8 15 2 23-2C57-3 80 10 64 27c-7 7-16 3-24-2m0 0c-4 8-7 13-13 18m13-18c4 8 8 13 14 18";
  return (
    <div className="r-talk-progress" role="progressbar" aria-label="結ぶまで" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio * 100)} data-stage={stage} data-sway={replies === 0 ? "none" : replies % 2 ? "odd" : "even"}>
      <svg viewBox="0 0 342 40" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path className="r-talk-progress-goal" d={knot} transform="translate(151 7.5) scale(.5)" strokeWidth="5.2" />
        <g className="r-talk-progress-threads">
          <path d={`M2 20 C38 36 57 5 93 19 S132 32 ${loop ? 151 : 171} 20`} pathLength="1" strokeDasharray="1" style={{ strokeDashoffset: 1 - reach }} />
          <path d={`M340 20 C304 4 285 35 249 21 S210 8 ${loop ? 191 : 171} 20`} pathLength="1" strokeDasharray="1" style={{ strokeDashoffset: 1 - reach }} />
        </g>
        <g className="r-talk-progress-knot">
          <path d={knot} transform="translate(151 7.5) scale(.5)" strokeWidth="5.2" pathLength="1" strokeDasharray="1" />
        </g>
      </svg>
    </div>
  );
}

function InsightCard({
  item,
  disabled,
  onReact,
}: {
  item: Extract<ChatItem, { kind: "insight" }>;
  disabled: boolean;
  onReact: (reaction: Reaction, words: string) => void;
}) {
  const [revising, setRevising] = useState<Reaction | null>(null);
  const [words, setWords] = useState("");
  const answered = item.reaction !== null;

  return (
    <>
      <div className="r-ema">
        <p className="r-eyebrow r-center">この旅のあなた</p>
        <h2>{item.label}</h2>
        <p>{item.sentence}</p>
        {item.inner && (
          <>
            <p className="r-eyebrow r-center r-ema-inner-title">いまのきみ</p>
            <p className="r-ema-inner">{item.inner}</p>
          </>
        )}
      </div>
      {answered ? (
        <p className="r-caption r-center">きみの答え：{REACTION_LABELS[item.reaction!]}</p>
      ) : revising ? (
        <div className="r-form-card">
          <p style={{ fontSize: 16, lineHeight: 1.8 }}>
            教えてくれて、ありがとう。
            <br />
            どこが違ったかな。話せるところだけ、聞かせて。
          </p>
          <label className="r-label" htmlFor="revise" style={{ marginTop: 14 }}>
            きみの言葉で
          </label>
          <textarea
            id="revise"
            className="r-field"
            rows={4}
            maxLength={300}
            placeholder="たとえば、寄り道より、一緒にいた人が大切だった"
            value={words}
            onChange={(e) => setWords(e.target.value)}
          />
          <p className="r-field-note">書かなくても、このまま進めるよ。</p>
          <button
            type="button"
            className="r-primary"
            style={{ marginTop: 12 }}
            disabled={disabled}
            onClick={() => onReact(revising, words.trim())}
          >
            <span>この気持ちで、伝える</span>
            <Icon name="arrow" />
          </button>
        </div>
      ) : (
        <>
          <p className="r-caption r-center">決めつけじゃないよ。きみは、どう思う？</p>
          <div className="r-choice-list">
            <button type="button" className="r-secondary" disabled={disabled} onClick={() => onReact("yes", "")}>
              合ってる <Icon name="check" />
            </button>
            <button type="button" className="r-secondary" disabled={disabled} onClick={() => setRevising("partly")}>
              ちょっと違う <Icon name="arrow" />
            </button>
            <button type="button" className="r-secondary" disabled={disabled} onClick={() => setRevising("no")}>
              違う <Icon name="arrow" />
            </button>
          </div>
        </>
      )}
    </>
  );
}

export function CookingStep({
  pageId,
  memory,
  media,
  initialItems,
  remoriName,
}: {
  pageId: string;
  memory: MemoryView;
  media: MediaItem[];
  initialItems: ChatItem[];
  remoriName: string;
}) {
  const router = useRouter();
  const [items, setItems] = useState<ChatItem[]>(initialItems);
  const [hasFinished, setHasFinished] = useState(false);
  const [draft, setDraft] = useState("");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [preparing, setPreparing] = useState(initialItems.length === 0);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const sending = useRef(false);
  const starting = useRef(false);
  const composing = useRef(false);

  const waitingForReaction = items.some((i) => i.kind === "insight" && i.reaction === null);
  const talking = items.length > 0;
  const last = items.at(-1);
  const asksPick = !busy && !preparing && !waitingForReaction && last?.kind === "memoreat" && last.text.includes(PICK_TOKEN) && media.length > 0;

  useEffect(() => {
    const bottom = bottomRef.current;
    if (!bottom) return;
    // 固定された入力欄に、最後の返事やエラーが隠れない分だけ空けてスクロールする。
    const footer = bottom.closest(".r-screen")?.querySelector(".r-footer");
    bottom.style.scrollMarginBottom = `${footer?.getBoundingClientRect().height ?? 0}px`;
    bottom.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [items, draft, busy, error]);

  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [busy]);

  async function run(request: ChatRequest) {
    if (sending.current) return;
    sending.current = true;
    setSlow(false);
    setBusy(true);
    setError(null);
    let text = "";
    let finished = false;
    let accepted = false;
    // 送ったらすぐ入力欄を空けて、自分の言葉を会話に出す（社長 10/15「話すボタンを送ってから、返信が来るまで、記入欄で止まってしまっている」）。
    // 届かなかったときだけ、入力欄に戻して再送できるようにする。
    if (request.kind === "message") {
      setInput("");
      setItems((prev) => [...prev, { kind: "me", text: request.text }]);
    }
    const commitText = () => {
      if (text.trim()) {
        const said = text;
        setItems((prev) => [...prev, { kind: "memoreat", text: said }]);
      }
      text = "";
      setDraft("");
    };

    try {
      const response = await fetch(`/api/p/${pageId}/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(request),
      });
      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? "うまく返せなかったみたい。もう一度、聞かせてくれる？");
      }
      accepted = true;
      // 回答待ちのカードは、受理されてから答え済みにする。失敗したら、そのまま押し直せる。
      if (request.kind === "reaction") {
        setItems((prev) => prev
          .map((item) => item.kind === "insight" && item.id === request.insightId ? { ...item, reaction: request.reaction } : item)
          .concat([{ kind: "me", text: request.words ? `${REACTION_LABELS[request.reaction]}\n${request.words}` : REACTION_LABELS[request.reaction] }]));
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let completed = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newline: number;
        while ((newline = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, newline);
          buffer = buffer.slice(newline + 1);
          if (!line) continue;
          const event = JSON.parse(line);
          if (event.t === "text") {
            text += event.v;
            setDraft(text);
          } else if (event.t === "insight") {
            commitText();
            setItems((prev) => [...prev, { kind: "insight", id: event.id, label: event.label, sentence: event.sentence, inner: event.inner, reaction: null }]);
          } else if (event.t === "finished") {
            finished = true;
            setHasFinished(true);
          } else if (event.t === "error") {
            setError(event.v);
          } else if (event.t === "done") {
            completed = true;
          }
        }
      }
      if (!completed) throw new TypeError("会話の応答が途中で途切れました");
      commitText();
    } catch (e) {
      commitText();
      if (!accepted && request.kind === "message") {
        setItems((prev) => {
          for (let i = prev.length - 1; i >= 0; i--) {
            const item = prev[i];
            if (item.kind === "me" && item.text === request.text) return [...prev.slice(0, i), ...prev.slice(i + 1)];
          }
          return prev;
        });
        setInput((current) => current || request.text);
      }
      setError(e instanceof TypeError ? "つながりが、少し途切れたみたい。もう一度、送ってみてね。" : (e as Error).message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
    if (finished) setTimeout(() => router.refresh(), 1800);
  }

  async function startConversation() {
    if (starting.current || sending.current) return;
    starting.current = true;
    setPreparing(true);
    setError(null);
    try {
      const response = await fetch(`/api/p/${pageId}/prep`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }).catch(() => null);
      setPreparing(false);
      if (!response || !response.ok) {
        const data = response ? await response.json().catch(() => ({})) : {};
        setError(data.error ?? "写真を、うまく見られなかったみたい。ページを開き直してね。");
        return;
      }
      await run({ kind: "start" });
    } finally {
      starting.current = false;
    }
  }

  // はじめて開いたとき：写真を見る → REMORIの最初のひとこと
  useEffect(() => {
    if (initialItems.length > 0 || started.current) return;
    started.current = true;
    void startConversation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function sendMessage() {
    if (sending.current || starting.current || busy || preparing || waitingForReaction) return;
    if (!talking) {
      void startConversation();
      return;
    }
    const text = input.trim();
    if (!text || text.length > 1000) return;
    void run({ kind: "message", text });
  }

  function pickPhoto(index: number) {
    if (sending.current || starting.current || busy || preparing || waitingForReaction) return;
    // 書きかけの言葉があれば、写真といっしょに送る
    const words = input.trim();
    void run({ kind: "message", text: `[[photo:${index}]]${words ? ` ${words}` : ""}` });
  }

  function react(insightId: string, reaction: Reaction, words: string) {
    if (sending.current || starting.current || busy || preparing) return;
    void run({ kind: "reaction", insightId, reaction, words: words || undefined });
  }

  return (
    <Screen
      title={tripTitle(memory)}
      subtitle={<span className="latin">{dotDate(memory.start_date)}</span>}
      footer={
        <>
          <form
            className="r-composer"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
          >
            <textarea
              aria-label="REMORIに話す"
              rows={1}
              placeholder={waitingForReaction ? "上の「この旅のあなた」に答えてね" : "思いつくまま、話してね"}
              value={input}
              maxLength={1000}
              disabled={busy || preparing || waitingForReaction || !talking}
              onChange={(e) => setInput(e.target.value)}
              onCompositionStart={() => (composing.current = true)}
              onCompositionEnd={() => (composing.current = false)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !composing.current && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
            />
            <button type="submit" className="r-primary" disabled={busy || preparing || waitingForReaction || (talking && !input.trim())}>
              <span>話す</span>
              <Icon name="send" />
            </button>
          </form>
          <FooterNote>うまく話そうとしなくて、大丈夫。</FooterNote>
        </>
      }
    >
      <StepThread current="話す" />
      <TalkProgress items={items} finished={hasFinished} />
      <Hero mood={busy || preparing ? "think" : "nod"} size={talking ? "small" : undefined} />

      {preparing && (
        <Pouch className="r-msg-remori">
          <div className="r-msg-label">
            <span className="latin">{remoriName}</span>
          </div>
          <p>写真を一枚ずつ、ゆっくり見ているよ。ちょっと待っててね。</p>
        </Pouch>
      )}
      {items.map((item, i) =>
        item.kind === "memoreat" ? (
          <RemoriSays key={i} text={item.text} media={media} name={remoriName} />
        ) : item.kind === "me" ? (
          <MeSays key={i} text={item.text} media={media} />
        ) : (
          <InsightCard key={item.id} item={item} disabled={busy} onReact={(r, w) => react(item.id, r, w)} />
        ),
      )}
      {draft && <RemoriSays text={draft} media={media} name={remoriName} />}
      {asksPick && <PhotoPicker media={media} disabled={busy} onPick={(n) => pickPhoto(n)} />}
      {busy && !draft && <Thinking name={remoriName} slow={slow} />}
      {error && <ErrorLine>{error}</ErrorLine>}
      <div ref={bottomRef} />
    </Screen>
  );
}

// 話したことを、あとから読み返す（何を聞かれて、何と答えたか）。結んだあとの画面で使う。
export function TalkLog({ items, media, name }: { items: ChatItem[]; media: MediaItem[]; name: string }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  return (
    <section className="r-talklog" aria-label="話したこと">
      <button type="button" className="r-secondary r-talklog-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span>{open ? "話したことを、閉じる" : "話したことを、読み返す"}</span>
        <Icon name="arrow" />
      </button>
      {open && (
        <div className="r-talklog-body">
          {items.map((item, i) =>
            item.kind === "memoreat" ? (
              <RemoriSays key={i} text={item.text} media={media} name={name} />
            ) : item.kind === "me" ? (
              <MeSays key={i} text={item.text} media={media} />
            ) : (
              <InsightCard key={item.id} item={item} disabled onReact={() => {}} />
            ),
          )}
        </div>
      )}
    </section>
  );
}
