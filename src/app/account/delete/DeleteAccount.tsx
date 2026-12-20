"use client";

import { useState } from "react";
import { ApiError, callApi } from "@/app/p/[pageId]/api";
import { ErrorLine, FooterNote, Hero, Pouch, Primary, Screen } from "@/components/remori/ui";

// 何が消えて、何が残るかを先に見せる（事実だけ）。もとに戻せないので、確かめたしるしを付けてから押せるようにする。
export function DeleteAccount({ email, initialDone = false }: { email: string | null; initialDone?: boolean }) {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(initialDone);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (busy || !checked) return;
    setBusy(true);
    setError(null);
    try {
      await callApi("/api/account", "DELETE", { confirm: true });
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "うまくいかなかったみたい。もう一度、試してみよう。");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Screen title="アカウントを消す" showBook={false}>
        <h1 className="r-heading">消したよ。</h1>
        <Hero mood="normal" size="small" />
        <Pouch>
          <p>旅の記録と、ログインのアカウントを消したよ。</p>
          <p className="r-caption" style={{ marginTop: 8 }}>
            REMORIは、だれのものでもない状態に戻ったよ。また使うときは、REMORIの底にさわってね。
          </p>
        </Pouch>
      </Screen>
    );
  }

  return (
    <Screen
      title="アカウントを消す"
      showBook={false}
      footer={
        <>
          <Primary onClick={remove} disabled={busy || !checked} busy={busy}>
            {busy ? "消しているよ…" : "アカウントを消す"}
          </Primary>
          {email && <FooterNote>{email} でログイン中</FooterNote>}
        </>
      }
    >
      <h1 className="r-heading">
        アカウントを、
        <br />
        消しますか？
      </h1>
      <Hero mood="think" size="small" />
      <Pouch>
        <p>消えるもの</p>
        <ul className="r-caption" style={{ margin: "6px 0 0", paddingLeft: "1.2em", listStyle: "disc" }}>
          <li>旅の記録（日付・場所・旅の名前）</li>
          <li>えらんだ写真と動画、思い出の動画</li>
          <li>REMORIとの会話と「この旅のあなた」</li>
          <li>REMORIが覚えていること、REMORIの呼び名</li>
          <li>ログインのアカウント</li>
        </ul>
        <p className="r-caption" style={{ marginTop: 10 }}>
          REMORIは手元に残り、だれのものでもない状態に戻るよ。
        </p>
      </Pouch>
      <label className="r-caption" style={{ display: "flex", gap: 8, alignItems: "center", margin: "4px auto 0" }}>
        <input type="checkbox" checked={checked} disabled={busy} onChange={(e) => setChecked(e.target.checked)} />
        消したら、もとに戻せないことを確かめた
      </label>
      {error && <ErrorLine>{error}</ErrorLine>}
    </Screen>
  );
}
