"use client";

import { useState } from "react";
import { callApi } from "@/app/p/[pageId]/api";
import { ErrorLine, Hero, Pouch, Primary } from "@/components/remori/ui";

// 事前登録の欄。登録できたら、REMORIがお礼を言う。
export function PreregisterForm({ source }: { source: string | null }) {
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("メールアドレスを確かめてね。");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await callApi("/api/preregister", "POST", { email: email.trim(), consent: true, source, website });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <>
        <Hero mood="happy" size="small" />
        <Pouch>
          <p>
            登録できたよ。ありがとう。
            <br />
            発売の日に、メールでお知らせします。
          </p>
        </Pouch>
      </>
    );
  }

  return (
    <form className="r-form-card" onSubmit={submit} noValidate>
      <label className="r-label" htmlFor="prereg-email">
        メールアドレス
      </label>
      <input
        id="prereg-email"
        className="r-field"
        type="email"
        inputMode="email"
        autoComplete="email"
        placeholder="you@example.com"
        value={email}
        aria-invalid={error ? true : undefined}
        onChange={(e) => setEmail(e.target.value)}
      />
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden
        className="hidden"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
      />
      <label className="r-consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>発売のお知らせを、このアドレスで受け取る</span>
      </label>
      <p className="r-field-note">登録は無料です。発売のお知らせのほかには使いません。</p>
      {error && <ErrorLine>{error}</ErrorLine>}
      <Primary type="submit" disabled={busy || !consent || email.trim() === ""} busy={busy}>
        事前登録する
      </Primary>
    </form>
  );
}
