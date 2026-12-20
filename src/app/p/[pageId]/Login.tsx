"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ErrorLine, FooterNote, Hero, Logo, Primary, Screen, TextButton } from "@/components/remori/ui";

type Step = "hello" | "email" | "code" | "password" | "setup" | "recover";
type Mode = "login" | "setup" | "recover";
type Reply = { stage?: "signedOut" | "complete" | "setup" | "password"; email?: string; requiresTag?: boolean; challenge?: string; error?: string };
export function SignIn({ initialStep = "hello", forDelete = false }: { initialStep?: Step; forDelete?: boolean } = {}) {
  const router = useRouter(), [step, setStep] = useState<Step>(forDelete && initialStep === "hello" ? "email" : initialStep);
  const [mode, setMode] = useState<Mode>(initialStep === "recover" || initialStep === "setup" ? initialStep : "login");
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [confirmation, setConfirmation] = useState(""), [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<string>(), [requiresTag, setRequiresTag] = useState(initialStep === "recover"), [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [sentAt, setSentAt] = useState(0), [now, setNow] = useState(Date.now);
  const pending = useRef(false), live = useRef(true);
  const [tag, setTag] = useState<{ kind: "page" | "remori"; id: string }>();
  async function api(path: string, body?: unknown): Promise<Reply> {
    const response = await fetch(`/api/auth/${path}`, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}), cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "もう一度試してね。");
    return data;
  }
  useEffect(() => {
    live.current = true;
    const match = /^\/(p|r)\/([a-zA-Z0-9_-]{1,128})$/.exec(location.pathname);
    void api("status").then(reply => {
      if (!live.current) return;
      if (match) setTag({ kind: match[1] === "p" ? "page" : "remori", id: match[2] });
      let recovering = false;
      try { recovering = sessionStorage.getItem("remori.auth.intent") === "recover"; } catch { /* 設定を持てないブラウザ */ }
      if (reply.stage === "setup" || reply.stage === "password") {
        setStep(reply.stage === "setup" ? "setup" : recovering ? "recover" : "password");
        setMode(reply.stage === "setup" ? "setup" : recovering ? "recover" : "login");
        setEmail(reply.email ?? ""); setRequiresTag(!!reply.requiresTag);
      } else if (reply.stage === "signedOut" && recovering) { setMode("recover"); setStep("email"); }
    }).catch(() => undefined);
    return () => { live.current = false; };
  }, []);
  useEffect(() => { if (step !== "code") return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, [step]);
  const waitLeft = Math.max(0, 60 - Math.floor((now - sentAt) / 1000));
  const run = (action: () => Promise<void>) => { if (pending.current) return; pending.current = true; setBusy(true); setError(null); void action().catch(e => { if (live.current) setError(e instanceof Error ? e.message : "つながりを確かめてね。"); }).finally(() => { pending.current = false; if (live.current) setBusy(false); }); };
  function rememberMode(next: Mode) { try { if (next === "recover") sessionStorage.setItem("remori.auth.intent", next); else sessionStorage.removeItem("remori.auth.intent"); } catch { /* 認証情報はここに保存しない */ } }
  function choose(next: Mode) { rememberMode(next); setMode(next); setPassword(""); setConfirmation(""); setCode(""); setChallenge(undefined); setError(null); }
  function receive(reply: Reply) { if (!live.current) return; setPassword(""); setConfirmation(""); setCode(""); if (reply.stage === "complete") { rememberMode("login"); router.refresh(); } else { setRequiresTag(!!reply.requiresTag); if (reply.stage === "setup") { setMode("setup"); setStep("setup"); } else { setStep(mode === "recover" ? "recover" : "password"); if (mode !== "recover") setMode("login"); } } }
  const send = () => run(async () => { const result = await api("email", { email: email.trim(), mode, password: mode === "login" ? password : undefined }); if (!live.current) return; setChallenge(result.challenge); setPassword(""); setCode(""); setStep("code"); setSentAt(Date.now()); setNow(Date.now()); });
  const verify = () => run(async () => receive(await api("verify", { email: email.trim(), code, mode, challenge })));
  const finish = () => run(async () => { if (mode !== "login" && password !== confirmation) throw new Error("2つのパスワードを同じにしてね。"); receive(await api("password", { password, mode, tag })); });
  const reset = () => run(async () => { await api("logout", {}); choose("login"); setStep("email"); });
  const field = (label: string, value: string, change: (value: string) => void, creating = false) => <label className="r-label">{label}<input className="r-field" type="password" autoComplete={creating ? "new-password" : "current-password"} value={value} maxLength={128} disabled={busy} onChange={e => change(e.target.value)} /></label>;
  if (step === "hello") return <Screen title="" showBook={false} footer={<><Primary onClick={() => setStep("email")}>ぼくと、はじめよう</Primary><FooterNote>アプリは無料・月額なし</FooterNote></>}><Logo/><Hero mood="normal" size="small"/><h1 className="r-heading r-center">はじめまして。<br/>ぼく、REMORI。</h1><p>きみの旅を、聞かせてね。</p></Screen>;
  if (step === "email") return <Screen title={forDelete ? "アカウントを消す" : "はじめの、ひと結び"} showBook={false} subtitle={mode === "login" ? "ログイン 1 / 2" : mode === "setup" ? "パスワードを決める前に" : "パスワードを忘れたとき"} footer={<><Primary disabled={busy || !email.trim() || (mode === "login" && !password)} busy={busy} onClick={send}>6桁の数字を送る</Primary><FooterNote>{mode === "login" ? "パスワードを確かめてから、メールを送るよ。" : "まず、メールを確かめるよ。"}</FooterNote></>}>
    <h1 className="r-heading">{mode === "login" ? <>メールとパスワードで、<br/>ログインしてね。</> : <>メールアドレスを<br/>教えてね。</>}</h1><Hero mood="normal" size="small"/>
    <form className="r-form-card" onSubmit={e => { e.preventDefault(); send(); }}><label className="r-label">メールアドレス<input className="r-field" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} disabled={busy}/></label>{mode === "login" && field("パスワード", password, setPassword)}<ErrorLine>{error}</ErrorLine></form>
    <TextButton disabled={busy} onClick={() => choose(mode === "setup" ? "login" : "setup")}>{mode === "setup" ? "パスワードでログインする" : "はじめて・パスワードを決める"}</TextButton><TextButton disabled={busy} onClick={() => choose(mode === "recover" ? "login" : "recover")}>{mode === "recover" ? "ログインに戻る" : "パスワードを忘れた"}</TextButton>{mode === "recover" && <p className="r-caption">メールの確認のあと、自分のREMORIの底にさわってね。</p>}
  </Screen>;
  if (step === "code") return <Screen title="メールを確かめる" subtitle={mode === "login" ? "ログイン 2 / 2" : "本人のメールを確かめる"} showBook={false} onBack={() => { if (!busy) setStep("email"); }} footer={<Primary disabled={busy || code.length !== 6} busy={busy} onClick={verify}>数字を確かめる</Primary>}>
    <h1 className="r-heading">メールに届いた<br/>6桁の数字を入れてね。</h1><Hero mood="nod" size="small"/><p className="r-center">{email}</p><form className="r-form-card" onSubmit={e => { e.preventDefault(); verify(); }}><label className="r-label">届いた6桁の数字<input className="r-field" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} disabled={busy}/></label><ErrorLine>{error}</ErrorLine><p className="r-caption">数字は、そのまま貼り付けても大丈夫。</p></form><TextButton disabled={busy || waitLeft > 0} onClick={() => mode === "login" ? setStep("email") : send()}>{waitLeft > 0 ? `あと${waitLeft}秒で、もう一度送れるよ` : "もう一度送る"}</TextButton>{mode === "login" && <p className="r-caption">もう一度送るときは、パスワードを確かめるよ。</p>}
  </Screen>;
  const creating = step !== "password", needTag = step === "recover" || requiresTag;
  return <Screen title={step === "recover" ? "パスワードを忘れたとき" : creating ? "パスワードを決める" : "あと、ひとつ"} subtitle={creating ? "REMORIと思い出を守るために" : "ログイン 2 / 2"} showBook={false} onBack={() => { if (!busy) reset(); }} footer={<Primary disabled={busy || !password || (creating && (!confirmation || (needTag && !tag)))} busy={busy} onClick={finish}>{creating ? "このパスワードで始める" : "ログインする"}</Primary>}>
    <h1 className="r-heading">{creating ? <>REMORIのパスワードを<br/>決めてね。</> : <>メールの確認ができたよ。</>}</h1><Hero mood="nod" size="small"/><p>{email}</p><p className="r-caption">{creating ? "8文字以上で、よくある言葉や数字だけは避けてね。" : "続けて、REMORIのパスワードを入れてね。"}</p>
    {creating && needTag && <div className="r-form-card"><p>{tag ? "このページを開いたアカウントが持ち主か、変更のときに確かめるよ。" : "自分のREMORIの底にさわって、このブラウザで開いてね。"}</p><a href="mailto:remori.official@gmail.com">REMORIが手元にないときのお問い合わせ</a></div>}
    <form className="r-form-card" onSubmit={e => { e.preventDefault(); finish(); }}>{field(creating ? "新しいパスワード" : "パスワード", password, setPassword, creating)}{creating && field("もう一度、同じパスワード", confirmation, setConfirmation, true)}<ErrorLine>{error}</ErrorLine></form>
    {!creating && <TextButton disabled={busy} onClick={() => { choose("recover"); setStep("recover"); }}>パスワードを忘れた</TextButton>}<TextButton disabled={busy} onClick={reset}>最初からログインする</TextButton>
  </Screen>;
}
