"use client";

import { useState } from "react";
import { callApi } from "@/app/p/[pageId]/api";
import { ErrorLine, Primary } from "@/components/remori/ui";
import { NOTICE_CONSENT } from "@/lib/reservation-terms";

// 同意してから「予約して支払う」。押すとStripeの決済画面へ移る（カードの番号はStripeの画面で入れる）。
export function ReserveButton({ priceYen }: { priceYen: number }) {
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    try {
      const { url } = await callApi<{ url: string }>("/api/reserve", "POST", { agree: true, consent: NOTICE_CONSENT.version, priceYen });
      window.location.href = url;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="r-form-card">
      <label className="r-consent">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>利用規約と特定商取引法にもとづく表記を読み、同意します。{NOTICE_CONSENT.text}</span>
      </label>
      <p className="r-field-note">次の画面で、届け先とカードを入れます。支払いが済むと、予約が確定します。</p>
      {error && <ErrorLine>{error}</ErrorLine>}
      <noscript>
        <p className="r-field-note">予約の手続きには、ブラウザのJavaScriptを使います。オンにしてから、このページを開き直してください。</p>
      </noscript>
      <Primary type="button" onClick={go} disabled={busy || !agree} busy={busy}>
        予約して支払う（{priceYen.toLocaleString("ja-JP")}円）
      </Primary>
    </div>
  );
}
