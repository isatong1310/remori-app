"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, callApi } from "./api";
import { ErrorLine, FooterNote, Hero, Icon, Pouch, Primary, Screen, TextButton } from "@/components/remori/ui";

// 思い出を開く前の画面：ログイン（01〜03・29）→ 思い出をアカウントにつなぐ（04・30）→ 呼び名（05）。
// 旧データ用の本・ページの登録処理は維持し、実物の本の購入やタッチは案内しない。

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const pending = useRef(false);
  async function run(action: () => Promise<unknown>, refresh = true) {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
      if (refresh) router.refresh();
      else {
        pending.current = false;
        setBusy(false);
      }
      return true;
    } catch (e) {
      pending.current = false;
      setError(e instanceof ApiError ? e : new ApiError((e as Error).message, 500));
      setBusy(false);
      return false;
    }
  }
  return { busy, error, setError, run };
}

export { SignIn } from "./Login";

export function LinkBook({
  pageId,
  email,
  needsCode,
  firstBook = false,
}: {
  pageId: string;
  email: string | null;
  needsCode: boolean;
  firstBook?: boolean;
}) {
  const { busy, error, run } = useAction();
  const [code, setCode] = useState("");
  const link = () => run(() => callApi(`/api/p/${pageId}/link`, "POST", { code: needsCode ? code.trim() : null }));
  const wrong = error && error.status === 403;

  if (!needsCode && firstBook) {
    // はじめて思い出をつなぐ。内部では旧データの本をアカウントにつなぐ。
    return (
      <Screen
        title="思い出を、きみのものに"
        subtitle="はじめに、ひとつだけ"
        footer={
          <>
            <Primary onClick={link} disabled={busy} busy={busy}>
              {busy ? "思い出と、つないでいるよ…" : "思い出を、アカウントにつなぐ"}
            </Primary>
            {email && <FooterNote>{email} でログイン中</FooterNote>}
          </>
        }
      >
        <h1 className="r-heading">
          ぼくとの思い出を、
          <br />
          きみのものに。
        </h1>
        <Hero mood="book" />
        <Pouch>
          <p>ここに結ぶ思い出は、きみしか開けなくなるよ。</p>
        </Pouch>
        {error && <ErrorLine>{error.message}</ErrorLine>}
      </Screen>
    );
  }

  if (!needsCode) {
    // 次の思い出をつなぐ。内部では旧データの本をアカウントにつなぐ。
    return (
      <Screen
        title="旅の本"
        subtitle="アプリの中の本"
        footer={
          <>
            <Primary onClick={link} disabled={busy} busy={busy}>
              {busy ? "思い出と、つないでいるよ…" : "思い出を、アカウントにつなぐ"}
            </Primary>
            {email && <FooterNote>{email} でログイン中</FooterNote>}
          </>
        }
      >
        <h1 className="r-heading">
          次の思い出だね。
          <br />
          ここにも、旅を結ぼう。
        </h1>
        <Hero mood="book" />
        <Pouch>
          <p>前の旅も、ぼくは覚えているよ。</p>
        </Pouch>
        {error && <ErrorLine>{error.message}</ErrorLine>}
      </Screen>
    );
  }

  return (
    <Screen
      title="思い出を、きみのものに"
      subtitle={wrong ? "コードを確かめる" : "はじめに、ひとつだけ"}
      footer={
        <>
          <Primary onClick={link} disabled={busy || code.trim() === ""} busy={busy}>
            {busy ? "思い出と、つないでいるよ…" : wrong ? "もう一度、確かめる" : "思い出を、アカウントにつなぐ"}
          </Primary>
          <FooterNote>{wrong ? "ほかの人のREMORIなら、持ち主に聞いてね。" : "メールの6桁とは、別のコードだよ。"}</FooterNote>
        </>
      }
    >
      <h1 className="r-heading">
        {wrong ? (
          <>
            シールの文字を、
            <br />
            もう一度見てね。
          </>
        ) : (
          <>
            ぼくの底にある
            <br />
            コードを入れてね。
          </>
        )}
      </h1>
      <div className="r-bottom-guide" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/remori/ornaments/bottom-sticker-guide.svg" alt="" />
        <span className="r-bottom-guide-label">XXXX-XXXX</span>
      </div>
      {!wrong && (
        <p className="r-caption r-center">
          ぼくをそっと裏返すと、
          <br />
          底に小さなシールがあるよ。
        </p>
      )}
      <form
        className="r-form-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.trim()) link();
        }}
      >
        <label className="r-label" htmlFor="link-code">
          底のシールのコード
        </label>
        <input
          id="link-code"
          className="r-field latin"
          value={code}
          maxLength={40}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          placeholder="ACDE-FHJK"
          aria-invalid={wrong || undefined}
          aria-describedby="link-note"
          onChange={(e) => setCode(e.target.value)}
        />
        {wrong ? (
          <ErrorLine id="link-note">
            このコードが見つからなかったよ。
            <br />
            シールと同じ文字か、見てみてね。
          </ErrorLine>
        ) : (
          <p id="link-note" className="r-field-note">
            シールに書かれたとおりに入れてね。
          </p>
        )}
        {error && !wrong && <ErrorLine>{error.message}</ErrorLine>}
      </form>
      <Pouch>
        <p>{wrong ? "ぼくの底にある、小さなシールのコードだよ。" : "コードを入れると、ここに結ぶ思い出はきみしか開けなくなるよ。"}</p>
      </Pouch>
      {email && (
        <p className="r-caption r-center">
          {email} でログイン中
          <br />
          <SignOutButton>ちがうメールで、ログインし直す</SignOutButton>
        </p>
      )}
    </Screen>
  );
}

export function NameRemori() {
  const { busy, error, run } = useAction();
  const [name, setName] = useState("リモリ");
  const length = [...new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(name.trim())].length;
  const invalid = length === 0 ? "呼んでほしい名前を入れてね。" : length > 12 ? "12文字までの名前で、呼んでね。" : null;

  return (
    <Screen
      title="きみのREMORI"
      subtitle="これから、よろしくね"
      footer={
        <>
          <Primary onClick={() => run(() => callApi("/api/owner/name", "POST", { name: name.trim() }))} disabled={busy || !!invalid} busy={busy}>
            この名前で、はじめる
          </Primary>
          <FooterNote>そのまま「リモリ」でも大丈夫。</FooterNote>
        </>
      }
    >
      <h1 className="r-heading">
        ぼくのこと、
        <br />
        なんて呼ぶ？
      </h1>
      <Hero mood="happy" />
      <div className="r-form-card">
        <label className="r-label" htmlFor="remori-name">
          ぼくの名前
        </label>
        <input
          id="remori-name"
          className="r-field"
          value={name}
          placeholder="好きな名前を入れてね"
          aria-invalid={invalid ? true : undefined}
          aria-describedby="name-note"
          onChange={(e) => setName(e.target.value)}
        />
        {invalid ? (
          <ErrorLine id="name-note">{invalid}</ErrorLine>
        ) : (
          <p id="name-note" className="r-field-note">
            話すとき、この名前で出てくるよ。
          </p>
        )}
        {error && <ErrorLine>{error.message}</ErrorLine>}
      </div>
      <Pouch>
        <p>
          きみに呼んでもらうの、
          <br />
          楽しみだな。
        </p>
      </Pouch>
    </Screen>
  );
}

// REMORI本体（底のフタのNFC）を、ログイン中のアカウントのものにする（コードなし・最初に押した人のもの）。
export function LinkRemori({ remoriId, email }: { remoriId: string; email: string | null }) {
  const { busy, error, run } = useAction();
  const link = () => run(() => callApi(`/api/r/${remoriId}/link`, "POST", {}));
  return (
    <Screen
      title="REMORIを、自分のものに"
      subtitle="はじめに、ひとつだけ"
      footer={
        <>
          <Primary onClick={link} disabled={busy} busy={busy}>
            {busy ? "つないでいるよ…" : "このREMORIを、自分のものに"}
          </Primary>
          {email && <FooterNote>{email} でログイン中</FooterNote>}
        </>
      }
    >
      <h1 className="r-heading">
        ぼくを、
        <br />
        きみのものに。
      </h1>
      <Hero mood="happy" />
      <Pouch>
        <p>ぼくの底にタッチすると、きみの旅のぜんぶと、ぼくが覚えていることが開くよ。</p>
      </Pouch>
      {error && <ErrorLine>{error.message}</ErrorLine>}
    </Screen>
  );
}

export function LoosePage({ pageId }: { pageId: string }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [joined, setJoined] = useState(false);

  async function attach() {
    if (await run(() => callApi(`/api/p/${pageId}/attach`, "POST", {}), false)) setJoined(true);
  }

  if (joined) {
    return (
      <Screen
        title="旅の本"
        footer={
          <>
            <Primary onClick={() => router.refresh()}>このページを開く</Primary>
            <FooterNote>このページに、新しい旅を結べるよ。</FooterNote>
          </>
        }
      >
        <h1 className="r-heading">
          この本に、
          <br />
          加わったよ。
        </h1>
        <Hero mood="happy" />
        <Pouch>
          <p>
            また、旅を結べるね。
            <br />
            次はどんな景色に会うのかな。
          </p>
        </Pouch>
      </Screen>
    );
  }

  return (
    <Screen
      title="旅の本"
      subtitle="新しいページ"
      footer={
        <Primary onClick={attach} disabled={busy} busy={busy}>
          {busy ? "思い出と、つないでいるよ…" : "アプリの中の本に、加える"}
        </Primary>
      }
    >
      <h1 className="r-heading">
        新しいページだね。
        <br />
        アプリの本に、加えよう。
      </h1>
      <Hero mood="happy" />
      {error && (
        <ErrorLine>{error.message}</ErrorLine>
      )}
    </Screen>
  );
}

export function OtherOwner({ subject = "book" }: { subject?: "book" | "remori" } = {}) {
  const remori = subject === "remori";
  return (
    <Screen
      title={remori ? "このREMORIについて" : "この思い出について"}
      subtitle="安心して使うために"
      footer={
        <>
          <SignOutButton primary>自分のメールで、ログインし直す</SignOutButton>
          <FooterNote>持ち主の名前や旅は、表示しないよ。</FooterNote>
        </>
      }
    >
      <h1 className="r-heading">
        これは、
        <br />
        {remori ? "ほかの人のREMORIみたい。" : "ほかの人の思い出みたい。"}
      </h1>
      <Hero mood="normal" />
      <div className="r-error-symbol" aria-hidden>
        <Icon name="shield" />
      </div>
      <Pouch>
        <p>
          {remori ? "このREMORIが覚えていることは、" : "ここに結んだ思い出は、"}
          <br />
          持ち主だけが開けるよ。
        </p>
        <p className="r-caption" style={{ marginTop: 8 }}>
          {remori ? "自分のREMORIなら" : "自分の思い出なら"}、ログイン中のメールを確かめてね。
        </p>
      </Pouch>
    </Screen>
  );
}

export function PageMissing({ subject = "book" }: { subject?: "book" | "remori" } = {}) {
  const remori = subject === "remori";
  return (
    <Screen title="REMORI" showBook>
      <h1 className="r-heading">
        {remori ? "このREMORIが" : "このページが"}
        <br />
        見つからなかったよ。
      </h1>
      <Hero mood="nod" />
      <Pouch>
        <p>REMORIの底に、もう一度さわってみてね。</p>
      </Pouch>
    </Screen>
  );
}

function SignOutButton({ children, primary }: { children: React.ReactNode; primary?: boolean }) {
  const { busy, error, run } = useAction();
  const signOut = () => run(() => callApi("/api/auth/logout", "POST", {}));
  return <>{primary ? (
    <Primary onClick={signOut} disabled={busy}>
      {children}
    </Primary>
  ) : (
    <TextButton onClick={signOut} disabled={busy}>
      {children}
    </TextButton>
  )}{error && <span role="alert" className="r-error">{error.message}</span>}</>;
}
