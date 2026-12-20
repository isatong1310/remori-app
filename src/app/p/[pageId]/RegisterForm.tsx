"use client";

import { useMemo, useRef, useState } from "react";
import { PlaceMap, type LatLng } from "@/components/PlaceMap";
import { tripDays, type Companions } from "@/lib/trip";
import { callApi } from "./api";
import { ErrorLine, FooterNote, Hero, Icon, Pouch, Primary, RegSteps, Screen, dotDate } from "@/components/remori/ui";
import type { MemoryView } from "./PageFlow";

// 旅の登録（画面09〜12）：日付 → 誰と → 場所 → 名前。1画面で考えることは1つ。

type Candidate = { name: string; detail: string; lat: number; lng: number };

// 見本の6択のうち、記録の種類（Companions）に対応する5つ。「仲間」は友だちにまとめる。
const COMPANION_CHOICES: { key: Companions; label: string }[] = [
  { key: "solo", label: "ひとり" },
  { key: "friends", label: "友だち" },
  { key: "family", label: "家族" },
  { key: "partner", label: "大切な人" },
  { key: "other", label: "そのほか" },
];

const WEEK = ["月", "火", "水", "木", "金", "土", "日"];
const MAX_DAYS = 30;

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const todayIso = () => {
  const now = new Date();
  return iso(now.getFullYear(), now.getMonth(), now.getDate());
};
function addDays(date: string, days: number) {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(y, m - 1, d + days);
  return iso(next.getFullYear(), next.getMonth(), next.getDate());
}

function Calendar({ value, days, onChange }: { value: string; days: number; onChange: (date: string) => void }) {
  const base = value || todayIso();
  const [month, setMonth] = useState(() => {
    const [y, m] = base.split("-").map(Number);
    return { y, m: m - 1 };
  });
  const end = value ? addDays(value, days - 1) : "";

  const cells = useMemo(() => {
    const first = new Date(month.y, month.m, 1);
    const offset = (first.getDay() + 6) % 7; // 月曜はじまり
    return Array.from({ length: 42 }, (_, i) => {
      const date = new Date(month.y, month.m, 1 - offset + i);
      return { date: iso(date.getFullYear(), date.getMonth(), date.getDate()), day: date.getDate(), inMonth: date.getMonth() === month.m };
    });
  }, [month]);

  const move = (delta: number) =>
    setMonth(({ y, m }) => {
      const next = new Date(y, m + delta, 1);
      return { y: next.getFullYear(), m: next.getMonth() };
    });

  return (
    <div className="r-cal">
      <div className="r-cal-head">
        <button type="button" className="r-icon-button" onClick={() => move(-1)} aria-label="前の月">
          <Icon name="back" />
        </button>
        <span>
          {month.y} / {pad(month.m + 1)}
        </span>
        <button type="button" className="r-icon-button" onClick={() => move(1)} aria-label="次の月">
          <Icon name="arrow" />
        </button>
      </div>
      <div className="r-cal-week" aria-hidden>
        {WEEK.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="r-cal-days">
        {cells.map((c) => {
          const selected = c.date === value || c.date === end;
          const inRange = value && c.date > value && c.date < end;
          const [, cm, cd] = c.date.split("-").map(Number);
          return (
            <button
              key={c.date}
              type="button"
              className={`r-cal-day ${c.inMonth ? "" : "faint"} ${selected ? "selected" : ""} ${inRange ? "in-range" : ""}`}
              aria-pressed={c.date === value}
              aria-label={`${cm}月${cd}日`}
              onClick={() => onChange(c.date)}
            >
              {c.day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function RegisterForm({
  pageId,
  pageLabel,
  initial,
  onDone,
  onCancel,
  initialStep = 0,
}: {
  pageId: string;
  pageLabel: string;
  initialStep?: number;
  initial: MemoryView | null;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const [step, setStep] = useState(initialStep);
  const [startDate, setStartDate] = useState(initial?.start_date ?? "");
  const [days, setDays] = useState(initial?.start_date && initial?.end_date ? tripDays(initial.start_date, initial.end_date) : 1);
  const [companions, setCompanions] = useState<Companions | null>(initial?.companions ?? null);
  const [placeName, setPlaceName] = useState(initial?.place_name ?? "");
  const [point, setPoint] = useState<LatLng | null>(
    initial?.place_lat != null && initial?.place_lng != null ? { lat: initial.place_lat, lng: initial.place_lng } : null,
  );
  // 地名が自動で入ったもの（探した・ピンを立てた）なら、ピンを動かしたときに書き換える。自分で打った名前は残す
  const [autoName, setAutoName] = useState(!initial?.place_name);
  const [pinName, setPinName] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const placeRequest = useRef(0);
  const submitting = useRef(false);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const endDate = startDate ? addDays(startDate, days - 1) : "";
  const back = () => {
    if (busy) return;
    placeRequest.current++;
    setSearching(false);
    setResolving(false);
    if (step === 0) onCancel?.();
    else setStep(step - 1);
  };

  async function search() {
    if (!placeName.trim()) return;
    const requestId = ++placeRequest.current;
    setSearching(true);
    setResolving(false);
    setError(null);
    try {
      const response = await fetch(`/api/geocode?q=${encodeURIComponent(placeName.trim())}`);
      const data = await response.json();
      if (requestId !== placeRequest.current) return;
      if (!response.ok) throw new Error(data.error);
      setCandidates(data.results);
      if (data.results.length === 1) choose(data.results[0]);
    } catch {
      if (requestId === placeRequest.current) setError("地図を読み込めなかったみたい。地名だけでも、先に進めるよ。");
    } finally {
      if (requestId === placeRequest.current) setSearching(false);
    }
  }

  function choose(candidate: Candidate) {
    placeRequest.current++;
    setSearching(false);
    setResolving(false);
    setPoint({ lat: candidate.lat, lng: candidate.lng });
    setPlaceName(candidate.name);
    setAutoName(true);
    setPinName(candidate.name);
    setCandidates(null);
  }

  async function pick(next: LatLng) {
    const requestId = ++placeRequest.current;
    setResolving(true);
    setSearching(false);
    setPoint(next);
    setCandidates(null);
    setPinName("…");
    try {
      const response = await fetch(`/api/geocode/reverse?lat=${next.lat}&lng=${next.lng}`);
      const data = await response.json();
      if (requestId !== placeRequest.current) return;
      const name: string | null = response.ok ? data.name : null;
      setPinName(name ?? "ここ");
      if (name && (autoName || !placeName.trim())) {
        setPlaceName(name);
        setAutoName(true);
      }
    } catch {
      if (requestId === placeRequest.current) setPinName("ここ");
    } finally {
      if (requestId === placeRequest.current) setResolving(false);
    }
  }

  async function submit() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      await callApi(`/api/p/${pageId}/memory`, "POST", {
        // 自動の旅名もAPIの60文字以内に収め、絵文字の途中では切らない。
        title: title.trim() || `${placeName.trim().slice(0, 58).replace(/[\uD800-\uDBFF]$/, "")}の旅`,
        startDate,
        endDate,
        companions: companions ?? "other",
        companionsNote: initial?.companions_note ?? undefined,
        placeName: placeName.trim(),
        placeLat: point?.lat ?? null,
        placeLng: point?.lng ?? null,
      });
      onDone();
    } catch (e) {
      submitting.current = false;
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const common = { title: "旅の登録", subtitle: pageLabel, onBack: step === 0 && !onCancel ? undefined : back };

  if (step === 0) {
    return (
      <Screen
        {...common}
        footer={
          <>
            <Primary disabled={!startDate} onClick={() => setStep(1)}>
              この日で、次へ
            </Primary>
            <FooterNote>あとから直せるよ。</FooterNote>
          </>
        }
      >
        <RegSteps current={0} />
        <h1 className="r-heading">その旅は、いつ？</h1>
        <Calendar value={startDate} days={days} onChange={setStartDate} />
        <div className="r-days-row">
          <span>
            何日間の旅？
            <br />
            <span className="r-caption">数日間なら、はじまりの日を選んでね。</span>
          </span>
          <div className="r-days-stepper">
            <button type="button" aria-label="1日へらす" disabled={days <= 1} onClick={() => setDays(days - 1)}>
              −
            </button>
            <span className="latin" aria-live="polite" style={{ minWidth: 48, textAlign: "center" }}>
              {days === 1 ? "日帰り" : `${days}日`}
            </span>
            <button type="button" aria-label="1日ふやす" disabled={days >= MAX_DAYS} onClick={() => setDays(days + 1)}>
              ＋
            </button>
          </div>
        </div>
      </Screen>
    );
  }

  if (step === 1) {
    return (
      <Screen
        {...common}
        footer={
          <>
            <Primary onClick={() => setStep(2)}>次へ</Primary>
            <FooterNote>いまは選ばなくても進めるよ。</FooterNote>
          </>
        }
      >
        <RegSteps current={1} />
        <h1 className="r-heading">だれと行った旅？</h1>
        <Hero mood="nod" size="small" />
        <div className="r-chips">
          {COMPANION_CHOICES.map((c) => (
            <button
              key={c.key}
              type="button"
              className="r-chip"
              aria-pressed={companions === c.key}
              onClick={() => setCompanions(companions === c.key ? null : c.key)}
            >
              {companions === c.key && <Icon name="check" />}
              {c.label}
            </button>
          ))}
        </div>
        <p className="r-caption r-center">
          名前は書かなくて大丈夫。
          <br />
          ぼくに話せる範囲で、教えてね。
        </p>
      </Screen>
    );
  }

  if (step === 2) {
    return (
      <Screen
        {...common}
        footer={
          <>
            <Primary disabled={!placeName.trim() || searching || resolving} onClick={() => setStep(3)}>
              この場所で、次へ
            </Primary>
            <FooterNote>細かな場所まで決めなくても大丈夫。</FooterNote>
          </>
        }
      >
        <RegSteps current={2} />
        <h1 className="r-heading">どこへ行ったの？</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            search();
          }}
        >
          <label className="r-label" htmlFor="place">
            地名で探す
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              id="place"
              className="r-field"
              value={placeName}
              maxLength={80}
              placeholder="例：鎌倉・由比ヶ浜"
              onChange={(e) => {
                placeRequest.current++;
                setSearching(false);
                setResolving(false);
                setCandidates(null);
                setPlaceName(e.target.value);
                setAutoName(false);
              }}
            />
            <button type="submit" className="r-secondary" style={{ flex: "none" }} disabled={searching || !placeName.trim()}>
              {searching ? "…" : "探す"}
            </button>
          </div>
        </form>
        {candidates && (
          <div className="r-form-card" style={{ padding: "8px 16px" }}>
            {candidates.length === 0 && (
              <p className="r-caption" style={{ padding: "10px 0" }}>
                見つからなかったよ。地図をタップしても選べるよ。
              </p>
            )}
            {candidates.map((c, i) => (
              <button
                key={i}
                type="button"
                className="r-summary-row"
                style={{ width: "100%", background: "none", border: 0, textAlign: "left" }}
                onClick={() => choose(c)}
              >
                <Icon name="pin" />
                <span>
                  {c.name}
                  <span className="r-caption" style={{ display: "block" }}>
                    {c.detail}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
        <PlaceMap value={point} onPick={pick} />
        <p className="r-caption r-center" aria-live="polite">
          {point ? (
            <>
              <Icon name="pin" /> ピンの場所：{pinName ?? (placeName.trim() || "ここ")}
              <br />
              ピンは、指で動かせるよ。
            </>
          ) : (
            "地図をタップすると、ピンが立つよ。"
          )}
        </p>
        {error && <ErrorLine>{error}</ErrorLine>}
      </Screen>
    );
  }

  return (
    <Screen
      {...common}
      footer={
        <>
          <Primary disabled={busy} busy={busy} onClick={submit}>
            {busy ? "旅を、本に書いているよ…" : "この旅で、はじめる"}
          </Primary>
          <FooterNote>旅の名前は、あとから直せるよ。</FooterNote>
        </>
      }
    >
      <RegSteps current={3} />
      <h1 className="r-heading">
        あとで見つける、
        <br />
        旅の名前をつけよう。
      </h1>
      <div className="r-form-card">
        <label className="r-label" htmlFor="trip-title">
          旅の名前
        </label>
        <input
          id="trip-title"
          className="r-field"
          value={title}
          maxLength={24}
          placeholder={placeName.trim() ? `${placeName.trim()}の旅` : "例：海まで、寄り道"}
          onChange={(e) => setTitle(e.target.value)}
        />
        <p className="r-field-note">短い言葉で、きみらしく。空のままなら「{placeName.trim() || "場所"}の旅」にするね。</p>
      </div>
      <Pouch>
        <div className="r-summary-row">
          <Icon name="calendar" />
          <span className="latin">
            {dotDate(startDate)}
            {days > 1 ? ` 〜 ${dotDate(endDate)}` : ""}
          </span>
        </div>
        <div className="r-summary-row">
          <Icon name="heart" />
          <span>{companions === "solo" ? "ひとりで" : companions ? `${COMPANION_CHOICES.find((c) => c.key === companions)?.label}と` : "まだ選んでいない"}</span>
        </div>
        <div className="r-summary-row">
          <Icon name="pin" />
          <span>{placeName}</span>
        </div>
      </Pouch>
      <Hero mood="happy" size="tiny" knot={false} />
      {error && <ErrorLine>{error}</ErrorLine>}
    </Screen>
  );
}
