"use client";

// 旧ウェブのホーム：画面の本を押して目次を開き、1ページ＝1つの旅をめくる。
// 本が2冊以上なら後ろに本棚。下のタブは「ホーム」と「プロフィール（行った場所の地図）」。購入の案内は出さない。

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dotDate, Knot, Pouch, Screen, type RemoriMood } from "@/components/remori/ui";
import { Mascot } from "@/components/remori/Mascot";
import { TripMap, type TripPin } from "@/components/TripMap";
import type { ReflectionView } from "@/lib/reflection";
import { HomeReflection } from "./HomeReflection";
import styles from "./home.module.css";

export type HomePageView = {
  id: string;
  position: number;
  title: string | null;
  placeName: string | null;
  status: string | null;
  photo: string | null;
  startDate: string | null;
  endDate: string | null;
  lat: number | null;
  lng: number | null;
};
export type HomeBookView = { id: string; volume: number; pages: HomePageView[] };

const MAX_PAGES = 6;
const EMPTY_REFLECTION: ReflectionView = { tendencies: [], changes: [], trips: [] };
const VOLUME = ["一冊目", "二冊目", "三冊目", "四冊目", "五冊目", "六冊目"];
const volumeName = (n: number) => VOLUME[n - 1] ?? `${n}冊目`;
const two = (n: number) => String(n).padStart(2, "0");

// 旧共通部品の「手元の本にタッチ」という案内を、この画面では使わない。
function RemoriTripNote({ bookLabel, position, needsTouch = true, children }: { bookLabel: string; position: number; needsTouch?: boolean; children: React.ReactNode }) {
  return (
    <div className="r-book-touch">
      <p>{needsTouch ? "REMORIの底にさわって、" : "アプリで、"}<strong>{bookLabel}・{position}ページ目</strong>の旅を開いてね。</p>
      <p className="r-book-touch-detail">{children}</p>
    </div>
  );
}

const MOOD_ALT: Partial<Record<RemoriMood, string>> = {
  book: "本を抱えたREMORI",
  offer: "本を少し差し出すREMORI",
  normal: "REMORI",
  think: "考えているREMORI",
};

// 端末に残す小さな記憶（選んだ本・最後に見たページ）。使えない環境でも画面は普通に動く
function recall(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function keep(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* 保存できなくても困らない */
  }
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function TabIcon({ name }: { name: "home" | "profile" | "prev" | "next" | "close" }) {
  const paths = {
    home: (
      <>
        <path d="M3 10 12 3l9 7v10H3Z" />
        <path d="M9 20v-7h6v7" />
      </>
    ),
    profile: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
      </>
    ),
    prev: <path d="m15 5-7 7 7 7" />,
    next: <path d="m9 5 7 7-7 7" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
  };
  return (
    <svg className="h-svg" viewBox="0 0 24 24" aria-hidden>
      {paths[name]}
    </svg>
  );
}

function tripName(page: HomePageView) {
  return page.title ?? (page.placeName ? `${page.placeName}の旅` : "旅");
}
function tripDates(page: HomePageView) {
  if (!page.startDate) return "";
  if (!page.endDate || page.endDate === page.startDate) return dotDate(page.startDate);
  return `${dotDate(page.startDate)} — ${dotDate(page.endDate)}`;
}

type SlotKind = "bound" | "processing" | "progress" | "next" | "space";
function slotKind(page: HomePageView | undefined): SlotKind {
  if (!page) return "space";
  if (!page.status) return "next";
  if (page.status === "served") return "bound";
  if (page.status === "simmering") return "processing";
  return "progress";
}
const PROGRESS_LABEL: Record<string, string> = { registered: "旅の前", collecting: "選んでいる途中", cooking: "話している途中" };
function slotSpeech(position: number, page: HomePageView | undefined) {
  const kind = slotKind(page);
  if (kind === "bound") return `${position}ページ目、${tripName(page!)}`;
  if (kind === "processing") return `${position}ページ目、動画をつくっているよ`;
  if (kind === "progress") return `${position}ページ目、${tripName(page!)}、${PROGRESS_LABEL[page!.status!] ?? "途中"}`;
  if (kind === "next") return `${position}ページ目、次の旅へ`;
  return `${position}ページ目、空き`;
}

function BookCover({ volume, large }: { volume: number; large?: boolean }) {
  return (
    <span className={`h-cover ${large ? "large" : ""}`} aria-hidden>
      <Knot className="h-cover-knot" />
      <strong>思い出の本</strong>
      <small>{volumeName(volume)}</small>
    </span>
  );
}

function PageSheet({ position, page, ownedCount, volume }: { position: number; page: HomePageView | undefined; ownedCount: number; volume: number }) {
  const kind = slotKind(page);
  const top = (label: string) => (
    <div className="h-page-top">
      <span className="h-stamp latin">{two(position)}</span>
      <span>{label}</span>
    </div>
  );

  if (kind === "bound") {
    // ここは目次。動画と話したことを開くときは、REMORIの底にさわる。
    const p = page!;
    return (
      <div className="h-sheet">
        {top("結んだ旅")}
        <div className="h-photo">
          {p.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.photo} alt="" draggable={false} />
          ) : (
            <span className="h-photo-empty">写真を読み込めなかったよ</span>
          )}
        </div>
        <h2 className="h-trip-name">{tripName(p)}</h2>
        {p.placeName && <p className="h-place">{p.placeName}</p>}
        {tripDates(p) && <span className="h-date latin">{tripDates(p)}</span>}
        <RemoriTripNote bookLabel={volumeName(volume)} position={position}>動画と話したことが開くよ。</RemoriTripNote>
        <span className="h-sheet-wave" aria-hidden />
      </div>
    );
  }
  if (kind === "progress") {
    const p = page!;
    return (
      <div className="h-sheet">
        {top(PROGRESS_LABEL[p.status!] ?? "途中")}
        <div className="h-photo">
          {p.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.photo} alt="" draggable={false} />
          ) : (
            <span className="h-photo-empty">{p.status === "registered" ? "旅から帰ったら、写真を選ぼう。" : "写真は、旅の続きを開いて確かめてね。"}</span>
          )}
        </div>
        <h2 className="h-trip-name">{tripName(p)}</h2>
        {p.placeName && <p className="h-place">{p.placeName}</p>}
        {tripDates(p) && <span className="h-date latin">{tripDates(p)}</span>}
        <RemoriTripNote bookLabel={volumeName(volume)} position={position} needsTouch={p.status === "cooking"}>この旅の続きを開くよ。</RemoriTripNote>
        <span className="h-sheet-wave" aria-hidden />
      </div>
    );
  }
  if (kind === "processing") {
    // 動画ができたら、REMORIの底にさわって旅を開き、結ぶ。
    return (
      <div className="h-sheet processing">
        {top("旅の途中")}
        <div className="h-illust">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/remori/characters/think.webp" alt="考えているREMORI" />
          <Knot className="h-illust-knot" />
        </div>
        <h2 className="h-trip-name small">動画をつくっているよ</h2>
        <RemoriTripNote bookLabel={volumeName(volume)} position={position}>動画ができたら、ここで結ぼう。</RemoriTripNote>
        <span className="h-sheet-wave" aria-hidden />
      </div>
    );
  }
  if (kind === "next") {
    return (
      <div className="h-sheet next">
        {top("まだのページ")}
        <div className="h-empty-illust">
          <span className="h-empty-pouch">
            <Knot className="h-empty-knot" />
            <span>＋</span>
          </span>
        </div>
        <h2 className="h-trip-name small">次の旅へ</h2>
        <p className="h-shortnote">どんな旅を、ここに結ぼうか。</p>
        <div className="r-book-touch"><p>アプリで、次の旅を登録してね。</p></div>
        <span className="h-sheet-wave" aria-hidden />
      </div>
    );
  }
  return (
    <div className="h-sheet space">
      {top("空き")}
      <div className="h-empty-illust">
        <span className="h-empty-pouch faint">
          <span className="latin">{two(position)}</span>
        </span>
      </div>
      <h2 className="h-trip-name small">ページが加わる場所</h2>
      <p className="h-shortnote">
        ここに、新しい旅が増えていくよ。
        <br />
        いま使えるページは、{ownedCount}ページ。
      </p>
      <span className="h-sheet-wave" aria-hidden />
    </div>
  );
}

// 行った場所（プロフィール）：旅の場所に写真のピンを立てて、どこへ行ったかを見返す（社長 10/13）
function TripAtlas({ books }: { books: HomeBookView[] }) {
  const trips = useMemo(
    () =>
      books
        .flatMap((b) => b.pages.map((p) => ({ ...p, volume: b.volume })))
        .filter((p) => p.lat !== null && p.lng !== null && p.status !== null)
        .sort((a, b) => (a.startDate ?? "").localeCompare(b.startDate ?? "")),
    [books],
  );
  const pins = useMemo<TripPin[]>(
    () => trips.map((t) => ({ id: t.id, lat: t.lat!, lng: t.lng!, photo: t.photo, label: `${tripName(t)}の場所` })),
    [trips],
  );
  const [selected, setSelected] = useState<string | null>(null);
  const trip = trips.find((t) => t.id === selected) ?? null;
  const places = new Set(trips.map((t) => t.placeName ?? `${t.lat},${t.lng}`)).size;

  return (
    <section className="h-atlas" aria-label="行った場所">
      <div className="h-atlas-head">
        <h1 tabIndex={-1}>行った場所</h1>
        <p className="latin">
          {trips.length ? `${places}か所・${trips.length}つの旅` : "まだ旅がないよ"}
        </p>
      </div>
      <TripMap pins={pins} selected={selected} onSelect={setSelected} />
      {trip ? (
        <div className="h-atlas-card">
          {trip.photo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={trip.photo} alt="" />
          )}
          <div className="h-atlas-info">
            <strong>{tripName(trip)}</strong>
            {trip.placeName && <p className="h-place">{trip.placeName}</p>}
            <small className="latin">{tripDates(trip)}</small>
            <RemoriTripNote bookLabel={volumeName(trip.volume)} position={trip.position} needsTouch={trip.status !== "registered" && trip.status !== "collecting"}>
              {trip.status === "served" ? "動画と話したことが開くよ。" : trip.status === "simmering" ? "動画ができたら、ここで結ぼう。" : PROGRESS_LABEL[trip.status!] ?? "旅の途中だよ。"}
            </RemoriTripNote>
          </div>
        </div>
      ) : (
        <p className="h-atlas-note">{trips.length ? "ピンか下の旅を押すと、本の何ページ目か分かるよ。" : "旅を登録すると、地図に場所がのるよ。"}</p>
      )}
      {trips.length > 0 && (
        <ol className="h-atlas-list">
          {trips.map((t) => (
            <li key={t.id}>
              <button type="button" aria-pressed={t.id === selected} onClick={() => setSelected(t.id)}>
                <span className="h-atlas-dot" aria-hidden />
                <span className="h-atlas-name">{tripName(t)}</span>
                <span className="h-atlas-date latin">{dotDate(t.startDate)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function HomeApp({
  books,
  reflection = EMPTY_REFLECTION,
  initialTab = "home",
  openPage = null,
}: {
  books: HomeBookView[];
  reflection?: ReflectionView | null;
  initialTab?: "home" | "profile";
  openPage?: string | null;
}) {
  const [tab, setTab] = useState<"home" | "profile">(initialTab);
  const [bookIdx, setBookIdx] = useState(0);
  const [view, setView] = useState<"home" | "opening" | "pages" | "closing">("home");
  const [phase, setPhase] = useState(0); // 開く演出の段（1：差し出す 2：手前へ 3：開く）
  const [mood, setMood] = useState<RemoriMood>("book");
  const [slot, setSlot] = useState(0);
  const [slide, setSlide] = useState<"" | "next" | "prev">("");
  const [swapping, setSwapping] = useState(false);
  const [hint, setHint] = useState(false);
  const [speech, setSpeech] = useState("");
  const timers = useRef<number[]>([]);
  const touch = useRef<{ x: number; y: number; swiped: boolean } | null>(null);
  const navigationKey = useRef("");
  const hasHomeHistory = useRef(false);
  const focusAfterChange = useRef(false);

  const book = books[bookIdx];
  const ownedCount = book?.pages.length ?? 0;
  const pageAt = useCallback((i: number) => book?.pages.find((p) => p.position === i + 1), [book]);
  const bound = book?.pages.filter((p) => p.status === "served").length ?? 0;
  const tripCount = books.reduce((count, b) => count + b.pages.filter((p) => p.status !== null).length, 0);
  const shelf = books.length >= 2;

  const later = (ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  // 同じホーム内の移動を履歴に残す。端末の「戻る」でも本を閉じられる。
  useEffect(() => {
    navigationKey.current = crypto.randomUUID();
    const onPop = (event: PopStateEvent) => {
      const target = event.state?.remoriHome;
      const ours = target?.key === navigationKey.current;
      hasHomeHistory.current = ours;
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current = [];
      setTab(ours && target.tab === "profile" ? "profile" : "home");
      setView(ours && target.view === "pages" ? "pages" : "home");
      setMood("book");
      setPhase(0);
      setSwapping(false);
      focusAfterChange.current = true;
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!focusAfterChange.current || view === "opening" || view === "closing") return;
    focusAfterChange.current = false;
    window.scrollTo({ top: 0, behavior: "instant" });
    const target = tab === "home" && view === "home"
      ? document.querySelector<HTMLElement>(".h-book-hit")
      : document.querySelector<HTMLElement>(".h-main h1");
    target?.focus({ preventScroll: true });
  }, [tab, view]);

  function rememberNavigation(nextTab: "home" | "profile", nextView: "home" | "pages") {
    const state = { ...window.history.state, remoriHome: { key: navigationKey.current, tab: nextTab, view: nextView } };
    if (hasHomeHistory.current) window.history.replaceState(state, "");
    else window.history.pushState(state, "");
    hasHomeHistory.current = true;
    focusAfterChange.current = true;
  }

  function returnHome() {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
    if (hasHomeHistory.current) {
      window.history.back();
      return;
    }
    focusAfterChange.current = true;
    setTab("home");
    setView("home");
    setMood("book");
    setPhase(0);
    setSwapping(false);
  }

  // 結んだページから来たとき（?page=）は、その本のそのページを開いて見せる
  useEffect(() => {
    if (!openPage) return;
    const idx = books.findIndex((b) => b.pages.some((p) => p.id === openPage));
    if (idx < 0) return;
    const position = books[idx].pages.find((p) => p.id === openPage)!.position;
    /* eslint-disable react-hooks/set-state-in-effect */
    setBookIdx(idx);
    setSlot(position - 1);
    setSpeech(slotSpeech(position, books[idx].pages.find((p) => p.id === openPage)));
    setView("pages");
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [books, openPage]);

  // 端末に残した「選んだ本」を戻す。はじめてのときだけ、本の合図を1回出す
  useEffect(() => {
    // 端末の記憶はブラウザでしか読めないので、表示のあとに1回だけ反映する
    const saved = recall("remori.home.book");
    const idx = books.findIndex((b) => b.id === saved);
    /* eslint-disable react-hooks/set-state-in-effect */
    if (idx >= 0 && !openPage) setBookIdx(idx);
    if (!recall("remori.home.hinted")) {
      setHint(true);
      keep("remori.home.hinted", "1");
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [books, openPage]);

  function firstSlot(b: HomeBookView) {
    const saved = Number(recall(`remori.home.page.${b.id}`));
    if (saved >= 0 && saved < MAX_PAGES && recall(`remori.home.page.${b.id}`) !== null) return saved;
    const first = b.pages[0]?.position;
    return first ? first - 1 : 0;
  }

  function open() {
    if (!book || view !== "home" || swapping) return;
    rememberNavigation("home", "pages");
    const start = firstSlot(book);
    setSlot(start);
    setSpeech(slotSpeech(start + 1, pageAt(start)));
    if (reducedMotion()) {
      setView("pages");
      return;
    }
    setView("opening");
    setPhase(1);
    setMood("offer");
    // ゆっくり開く（社長 10/13「本を開くときのエフェクトはめっちゃいいんだけど、それをもう少し、ゆっくりに」）
    later(420, () => setPhase(2));
    later(960, () => setPhase(3));
    later(1500, () => {
      setView("pages");
      setPhase(0);
    });
  }

  function close() {
    if (view !== "pages") return;
    if (reducedMotion()) {
      returnHome();
      return;
    }
    setView("closing");
    later(320, returnHome);
  }

  const go = useCallback(
    (delta: number) => {
      setSlot((current) => {
        const next = Math.min(MAX_PAGES - 1, Math.max(0, current + delta));
        if (next === current) return current;
        if (book) keep(`remori.home.page.${book.id}`, String(next));
        setSlide(delta > 0 ? "next" : "prev");
        setSpeech(slotSpeech(next + 1, pageAt(next)));
        return next;
      });
    },
    [book, pageAt],
  );

  useEffect(() => {
    if (view !== "pages") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "Escape") close();
      if (["ArrowRight", "ArrowLeft", "Escape"].includes(e.key)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, go]);

  function pickBook(i: number) {
    if (i === bookIdx || swapping || view !== "home") return;
    if (reducedMotion()) {
      keep("remori.home.book", books[i].id);
      setBookIdx(i);
      return;
    }
    setSwapping(true);
    later(240, () => {
      keep("remori.home.book", books[i].id);
      setBookIdx(i);
    });
    later(640, () => setSwapping(false));
  }

  function selectTab(next: "home" | "profile") {
    if (next === "home" && (tab !== "home" || view !== "home")) {
      returnHome();
      return;
    }
    if (next === tab) return;
    rememberNavigation(next, "home");
    // タブを離れたあとの古い演出で、戻ったホームを勝手に開かない。
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
    setTab(next);
    setView("home");
    setMood("book");
    setPhase(0);
    setSwapping(false);
  }

  const tabs = (
    <nav className="h-tabs" aria-label="メイン">
      {(["home", "profile"] as const).map((t) => (
        <button
          key={t}
          type="button"
          className={tab === t ? "selected" : ""}
          aria-current={tab === t ? "page" : undefined}
          onClick={() => selectTab(t)}
        >
          <TabIcon name={t} />
          {t === "home" ? "ホーム" : "プロフィール"}
        </button>
      ))}
    </nav>
  );

  const decor = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/remori/patterns/kasumi.svg" alt="" aria-hidden className="r-haze" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/remori/patterns/kumo.svg" alt="" aria-hidden className="r-cloud" />
    </>
  );

  if (tab === "profile") {
    return (
      <div className={`r-screen h-app ${styles.app}`}>
        {decor}
        <header className="h-nav">プロフィール
          <button type="button" className={styles.back} aria-label="ホームへ戻る" onClick={returnHome}><TabIcon name="prev" /></button>
        </header>
        <main className="h-main h-profile">
          <TripAtlas books={books} />
        </main>
        {tabs}
      </div>
    );
  }

  if (!book) {
    return (
      <div className={`r-screen h-app ${styles.app}`}>
        {decor}
        <header className="h-nav">
          思い出の本<small>ホーム</small>
        </header>
        <main className="h-main">
          <div className="h-greeting">
            <h1>おかえり。</h1>
            <p>まだ本がないみたい。</p>
          </div>
          <div className="h-hero">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/remori/characters/book.webp" alt="本を抱えたREMORI" className="r-mascot m-book" />
          </div>
          <p className="h-footnote">REMORIの底にさわって、アカウントにつないでね。</p>
          <HomeReflection reflection={reflection} tripCount={tripCount} />
        </main>
        {tabs}
      </div>
    );
  }

  if (view === "pages" || view === "closing") {
    const page = pageAt(slot);
    return (
      <div className={`r-screen h-app ${styles.app} ${view === "closing" ? "h-closing" : ""}`}>
        {decor}
        <header className="h-nav">
          思い出の本<small>{volumeName(book.volume)}</small>
          <button type="button" className="h-close" aria-label="目次を閉じる" onClick={close}>
            <TabIcon name="close" />
          </button>
        </header>
        <main className="h-main h-pager">
          <div className="h-pager-title">
            <h1 tabIndex={-1}>
              この本の目次
            </h1>
            <p>
              <span className="latin">
                {two(slot + 1)} / {two(MAX_PAGES)}
              </span>
              　・　いま使えるページ <span className="latin">{ownedCount}</span>
            </p>
          </div>
          <div
            className={`h-sheet-wrap ${slide}`}
            key={slot}
            onAnimationEnd={() => setSlide("")}
            onPointerDown={(e) => {
              touch.current = { x: e.clientX, y: e.clientY, swiped: false };
            }}
            onPointerCancel={() => { touch.current = null; }}
            onPointerUp={(e) => {
              const t = touch.current;
              if (!t) return;
              const dx = e.clientX - t.x;
              const dy = e.clientY - t.y;
              if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
                t.swiped = true;
                go(dx < 0 ? 1 : -1);
              }
            }}
            onClickCapture={(e) => {
              if (touch.current?.swiped) {
                e.preventDefault();
                e.stopPropagation();
                touch.current = null;
              }
            }}
          >
            <PageSheet position={slot + 1} page={page} ownedCount={ownedCount} volume={book.volume} />
          </div>
          <div className="h-pager-controls">
            <button type="button" className="h-arrow" aria-label="前のページ" disabled={slot === 0} onClick={() => go(-1)}>
              <TabIcon name="prev" />
            </button>
            <div className="h-dots" aria-hidden>
              {Array.from({ length: MAX_PAGES }, (_, i) => (
                <span key={i} className={`h-dot ${i === slot ? "active" : pageAt(i) ? "owned" : ""}`} />
              ))}
            </div>
            <button type="button" className="h-arrow" aria-label="次のページ" disabled={slot === MAX_PAGES - 1} onClick={() => go(1)}>
              <TabIcon name="next" />
            </button>
          </div>
          <p className="h-slide-hint">左右にスライドして、めくる</p>
          <button type="button" className="r-secondary h-wide" onClick={close}>
            目次を閉じる
          </button>
          <p className="h-sr" aria-live="polite">
            {speech}
          </p>
        </main>
        {tabs}
      </div>
    );
  }

  const opening = view === "opening";
  return (
    <div className={`r-screen h-app ${styles.app} ${shelf ? "h-shelf-mode" : ""} ${opening ? `h-opening phase-${phase}` : ""}`}>
      {decor}
      <header className="h-nav">
        REMORI<small>ホーム</small>
      </header>
      <main className="h-main">
        <div className="h-greeting">
          {opening && phase >= 2 ? (
            <h1>{volumeName(book.volume)}の目次だよ。</h1>
          ) : (
            <>
              <h1>おかえり。</h1>
              <p>{tripCount > 0 ? `きみの旅は、${tripCount}つになったよ。` : "最初の旅は、アプリで登録してね。"}</p>
              <a className={styles.jump} href="#reflection-title">ぼくが覚えていることへ ↓</a>
            </>
          )}
        </div>

        {shelf && (
          <div className="h-shelf" role="group" aria-label="本棚。棚の本を押すと、持ちかえるよ。">
            {books.map((b, i) => (
              <button key={b.id} type="button" className="h-shelf-item" aria-pressed={i === bookIdx} disabled={opening || swapping} onClick={() => pickBook(i)}>
                <BookCover volume={b.volume} />
                <span className="h-shelf-label">{i === bookIdx ? "いま抱えている本" : volumeName(b.volume)}</span>
              </button>
            ))}
          </div>
        )}

        <div className={`h-hero ${swapping ? "swapping" : ""}`}>
          {opening ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${mood}-${bookIdx}`}
              src={`/remori/characters/${phase >= 2 ? "normal" : mood}.webp`}
              alt={MOOD_ALT[mood] ?? "REMORI"}
              className="r-mascot m-offer"
            />
          ) : (
            <Mascot key={`${mood}-${bookIdx}`} mood={mood} alt={MOOD_ALT[mood] ?? "REMORI"} className="m-book" />
          )}
          {!opening && (
            <button type="button" className="h-book-hit" aria-label={`${volumeName(book.volume)}の目次を見る`} disabled={swapping} onClick={open}>
              <span className={`h-tap-pip ${hint ? "pulse" : ""}`} />
            </button>
          )}
          {opening && phase >= 2 && (
            <div className="h-floating">
              <BookCover volume={book.volume} large />
            </div>
          )}
        </div>

        {!opening && (
          <>
            <div className="h-touch-hint">画面の本を押すと、目次へ</div>
            <div className="h-summary">
              <h2>{volumeName(book.volume)}の思い出の本</h2>
              <p>
                {bound === 0
                  ? "まだ結んだ旅はないよ。"
                  : bound >= MAX_PAGES
                    ? "6つの旅で、1冊が完成したよ。"
                    : `${book.pages.length}ページのうち、${bound}つの旅を結んだよ。`}
              </p>
            </div>
          </>
        )}
        <button type="button" className="r-primary h-wide" onClick={open} disabled={opening || swapping}>
          <span>この本の目次を見る</span>
          <TabIcon name="next" />
        </button>
        {!opening && <HomeReflection reflection={reflection} tripCount={tripCount} />}
        <div className="h-book-purpose">
          <p>REMORIにさわって、旅を見返そう。</p>
          <p>動画と話したことは、REMORIの底にさわると30分だけ開くよ。</p>
        </div>
      </main>
      {tabs}
    </div>
  );
}

// REMORIから開いていないとき。ログイン状態にかかわらず中身は出さない。
export function HomeEntry() {
  return (
    <Screen title="REMORI" subtitle="きみの旅を、結ぶお守り" showBook={false}>
      <h1 className="r-heading big r-center">ぼくの底に、<br />スマホをタッチしてね。</h1>
      <Mascot mood="normal" alt="REMORI" className={styles.lockedImage} />
      <Pouch><p>動画と話したこと、ぼくが覚えていることは、ぼくの底にさわると30分だけ開くよ。</p>
        <p>旅の目次や登録、写真を選ぶことは、アプリだけでできるよ。</p></Pouch>
    </Screen>
  );
}
