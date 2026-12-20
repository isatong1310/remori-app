import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import * as AppleAuthentication from 'expo-apple-authentication';
import { Pressable } from '../components/feedback-pressable';
import { Button, Card, ErrorLine, fieldStyle, Heading, Hero, Logo, Note, Screen, Text, TextButton } from '../components/ui';
import { useTextLayout } from '../lib/text-layout';
import { EmailSign } from '../components/email-sign';
import { appleAvailable, signInWithApple, signInWithGoogle } from '../lib/social-sign-in';
import { ownerEmailMemory } from '../lib/intro-memory';
import { normalizeEmail } from '../lib/owner-email';
import { useAuth } from '../lib/auth';
import { acceptLogin, loginApi, type LoginReply } from '../lib/login-api';
import { scanTag } from '../lib/nfc';
import { useAndroidLinkGuard } from '../lib/use-android-link-guard';
import { LoginTouchGuide } from '../components/login-touch-guide';

type Step = 'hello' | 'email' | 'code' | 'password' | 'setup' | 'recover' | 'touch';
type Mode = 'login' | 'setup' | 'recover';
const services = { loginApi, acceptLogin, scanTag, signInWithGoogle, signInWithApple, appleAvailable };
export type LoginServices = typeof services;
type Props = { initialStep?: Step; preview?: boolean; platform?: 'ios' | 'android' };
export function SignIn(props: Props) {
  const { pendingSession, signOut } = useAuth();
  return <SignInFlow {...props} pendingUserId={pendingSession?.user.id} accessToken={pendingSession?.access_token} signOut={signOut} />;
}

// 通信・SNS・読取の境界だけを渡し、画面遷移と失敗からの復帰を開発Webでも確かめる。
export function SignInFlow({ initialStep = 'hello', preview = false, platform, pendingUserId, accessToken, signOut, io = services }: Props & {
  pendingUserId?: string; accessToken?: string; signOut: () => Promise<void>; io?: LoginServices;
}) {
  const { largeText, fontScale } = useTextLayout();
  const [step, setStep] = useState<Step>(initialStep), [mode, setMode] = useState<Mode>(initialStep === 'recover' ? 'recover' : initialStep === 'setup' || initialStep === 'touch' ? 'setup' : 'login');
  const [email, setEmail] = useState(preview ? 'you@example.com' : ''), [password, setPassword] = useState(''), [confirmation, setConfirmation] = useState(''), [code, setCode] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [apple, setApple] = useState(false), [ownerEmail, setOwnerEmail] = useState<string | null>(null);
  const [requiresTag, setRequiresTag] = useState(preview || initialStep === 'recover'), [challenge, setChallenge] = useState<string>();
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle'), [retry, setRetry] = useState(0);
  const [statusUserId, setStatusUserId] = useState<string>();
  const [scanning, setScanning] = useState(false), [socialBusy, setSocialBusy] = useState(false);
  const [sentAt, setSentAt] = useState(0), [now, setNow] = useState(Date.now);
  const pending = useRef(false), mounted = useRef(true), scan = useRef<AbortController | null>(null), modeRef = useRef(mode);
  const token = useRef(accessToken);
  const passwordInput = useRef<TextInput>(null);
  // トークンの自動更新で入力中の手順を巻き戻さない。再試行には最新のトークンを使う。
  useEffect(() => { token.current = accessToken; }, [accessToken]);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useAndroidLinkGuard(undefined, !!pendingUserId);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; scan.current?.abort(); }; }, []);
  useEffect(() => { if (!preview) { void io.appleAvailable().then(value => { if (mounted.current) setApple(value); }); void ownerEmailMemory.read().then(value => { if (mounted.current && value) { setOwnerEmail(value); setEmail(current => current || value); } }); } }, [preview, io]);
  useEffect(() => {
    if (preview || !pendingUserId) return;
    let live = true;
    void io.loginApi('status', undefined, token.current).then(reply => {
      if (!live) return;
      if (reply.stage === 'signedOut') throw new Error('時間がたったみたい。最初からログインしてね。');
      if (reply.stage !== 'setup' && reply.stage !== 'password') throw new Error('ログインを確かめられなかったよ。もう一度試してね。');
      setEmail(reply.email ?? ''); setRequiresTag(!!reply.requiresTag);
      const next = modeRef.current === 'recover' ? 'recover' : reply.stage === 'setup' ? 'setup' : 'login';
      setMode(next); setStep(next === 'login' ? 'password' : next); setStatusUserId(pendingUserId); setStatus('ready');
    }).catch(e => { if (live) { setStatusUserId(pendingUserId); setStatus('error'); setError(e instanceof Error ? e.message : 'もう一度試してね。'); } });
    return () => { live = false; };
  }, [pendingUserId, preview, retry, io]);
  useEffect(() => { if (step !== 'code') return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, [step]);
  const waitLeft = Math.max(0, 60 - Math.floor((now - sentAt) / 1000));
  async function run(action: () => Promise<void>) {
    if (pending.current) return; pending.current = true; setBusy(true); setError(null);
    try { await action(); } catch (e) { if (mounted.current) setError(e instanceof Error ? e.message : 'もう一度試してね。'); }
    finally { pending.current = false; if (mounted.current) setBusy(false); }
  }
  async function received(reply: LoginReply) {
    if (!mounted.current) return;
    await io.acceptLogin(reply);
    if (!mounted.current) return;
    setPassword(''); setConfirmation(''); setCode('');
    if (reply.stage !== 'complete') { setRequiresTag(!!reply.requiresTag); setStep(reply.stage === 'setup' ? 'setup' : mode === 'recover' ? 'recover' : 'password'); }
  }
  const send = () => void run(async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error('メールアドレスを確かめてね。');
    const reply = preview ? {} : await io.loginApi('email', { email: email.trim(), password: mode === 'login' ? password : undefined, mode });
    if (!mounted.current) return;
    setChallenge(reply.challenge); setPassword(''); setCode(''); setSentAt(Date.now()); setNow(Date.now()); setStep('code');
  });
  const verify = () => void run(async () => {
    if (code.length !== 6) return;
    if (preview) { if (mode !== 'login') setStep(mode); return; }
    await received(await io.loginApi('verify', { email: email.trim(), code, challenge, mode }));
  });
  const needTag = mode !== 'login' && (mode === 'recover' || requiresTag);
  const submitPassword = () => void run(async () => {
    if (mode !== 'login') {
      if ([...password].length < 8) throw new Error('パスワードは8文字以上にしてね。');
      if (password !== confirmation) throw new Error('2つのパスワードを同じにしてね。');
      // 必要な所有確認が終わるまで、パスワードは端末のメモリ内だけに保つ。
      if (needTag) { setStep('touch'); return; }
    }
    if (preview) return;
    await received(await io.loginApi('password', { password, mode }, accessToken));
  });
  function choose(next: Mode) { setMode(next); modeRef.current = next; setPassword(''); setConfirmation(''); setCode(''); setChallenge(undefined); setError(null); }
  const reset = () => void run(async () => { choose('login'); setStatus('idle'); setStep('email'); if (!preview) await signOut(); });
  const social = (kind: 'google' | 'apple') => void run(async () => {
    choose('login'); setSocialBusy(true);
    try { if (preview) { setMode('setup'); setStep('setup'); } else await (kind === 'apple' ? io.signInWithApple() : io.signInWithGoogle()); }
    finally { if (mounted.current) setSocialBusy(false); }
  });
  const touch = () => void run(async () => {
    const controller = new AbortController(); scan.current = controller; setScanning(true);
    try {
      const value = preview ? { kind: 'remori' as const, id: 'preview' } : await io.scanTag(controller.signal, 'スマホを、自分のREMORIの底にかざしてね。');
      if (!mounted.current || controller.signal.aborted || !value) return;
      if (value.kind !== 'remori') throw new Error('自分のREMORIの底に、スマホをかざしてね。');
      setScanning(false); scan.current = null;
      if (!preview) await received(await io.loginApi('password', { password, mode, tag: value }, accessToken));
    } finally { scan.current = null; if (mounted.current) setScanning(false); }
  });
  const passwordField = (label: string, value: string, set: (value: string) => void, creating = false) => <View style={{gap:8}}><Text style={fieldStyle.label}>{label}</Text><TextInput ref={label === 'パスワード' ? passwordInput : undefined} accessibilityLabel={label} value={value} onChangeText={set} editable={!busy} style={fieldStyle.input} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType={creating ? 'newPassword' : 'password'} autoComplete={creating ? 'new-password' : 'current-password'} maxLength={128} /></View>;
  const statusFailed = statusUserId === pendingUserId && status === 'error';
  if (!preview && pendingUserId && (statusUserId !== pendingUserId || status !== 'ready')) return <Screen title="ログインを確かめる" subtitle="次の手順を用意しているよ" blockBack={busy} footer={<>
    {statusFailed && <Button onPress={() => { setStatus('loading'); setError(null); setRetry(value => value + 1); }}>もう一度確かめる</Button>}
    <TextButton disabled={busy} onPress={reset}>最初からログインする</TextButton>
  </>}>
    <Heading>{statusFailed ? 'まだ、確かめられなかったよ。' : 'アカウントを確かめているよ。'}</Heading><Hero mood="nod" small/>
    {!statusFailed && <ActivityIndicator accessibilityLabel="ログインを確認中" color="#9C2625" />}
    <Note>このあと、REMORIのパスワードへ進むよ。</Note><ErrorLine>{error}</ErrorLine>
  </Screen>;
  if (step === 'hello') return <Screen title="" footer={<><Button onPress={() => { choose('setup'); setStep('email'); }}>はじめて使う</Button><Button secondary onPress={() => { choose('login'); setStep('email'); }}>ログインする</Button><Note>アプリは無料・月額なし</Note></>}><Logo/><Hero small/><Heading centered>ぼくに、思い出を{'\n'}聞かせてね。</Heading><Text style={{textAlign:'center'}}>写真を選んで、話して、動画に。{ '\n' }まずは、きみのアカウントを用意しよう。</Text></Screen>;
  if (step === 'email') return <Screen footerInScroll title="アカウント" subtitle={mode === 'login' ? 'ログイン 1 / 2' : mode === 'setup' ? 'はじめての登録' : 'パスワードを忘れたとき'} onBack={() => setStep('hello')} blockBack={busy} footer={<><Button busy={busy} disabled={!email.trim() || (mode === 'login' && !password)} onPress={send}>6桁の数字を送る</Button><Note>{mode === 'login' ? 'パスワードを確かめてから、メールを送るよ。' : 'まず、メールを確かめるよ。'}</Note></>}>
    <View accessibilityRole="radiogroup" accessibilityLabel="アカウントの手続き" style={{flexDirection:largeText?'column':'row',gap:8}}>{([{key:'setup',label:'はじめて登録'},{key:'login',label:'ログイン'}] as const).map(item=><Pressable key={item.key} accessibilityRole="radio" accessibilityLabel={item.label} accessibilityState={{checked:mode===item.key,disabled:busy}} disabled={busy} onPress={()=>choose(item.key)} style={{flex:largeText?undefined:1,minHeight:48,padding:12,borderWidth:1,borderColor:mode===item.key?'#9C2625':'#d8cfc4',borderRadius:12}}><Text style={{textAlign:'center'}}>{item.label}</Text></Pressable>)}</View>
    <Heading>{mode === 'login' ? 'おかえり。' : 'メールを教えてね。'}</Heading>
    {mode === 'login' && <View style={{gap:10}}>{apple && (Platform.OS === 'web' && __DEV__ ? <Button secondary busy={busy} onPress={() => social('apple')}>Appleで続ける</Button> : <AppleAuthentication.AppleAuthenticationButton buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE} buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK} cornerRadius={14} style={{height:52}} onPress={() => { if (!busy) social('apple'); }}/>)}<GoogleButton disabled={busy} onPress={() => social('google')}/><Note>Google・Appleのあとも、REMORIのパスワードを確かめるよ。</Note></View>}
    <ErrorLine>{error}</ErrorLine>{socialBusy && <Text accessibilityLiveRegion="polite">アカウントを確かめているよ…</Text>}
    <EmailSign compact email={email} onChangeText={setEmail} busy={busy} relief={false} onSubmit={() => mode === 'login' ? passwordInput.current?.focus() : send()}/>
    {mode === 'login' && passwordField('パスワード', password, setPassword)}
    {ownerEmail && normalizeEmail(email) !== ownerEmail && <Card><Text>前に使ったメールは {ownerEmail} だよ。</Text><TextButton disabled={busy} onPress={() => setEmail(ownerEmail)}>前のメールにする</TextButton></Card>}
    {mode !== 'setup' && <TextButton disabled={busy} onPress={() => choose(mode === 'recover' ? 'login' : 'recover')}>{mode === 'recover' ? 'ログインに戻る' : 'パスワードを忘れた'}</TextButton>}
    {mode === 'recover' && <Note>メールの確認 → 新しいパスワード → 自分のREMORIにタッチ、の順に進むよ。</Note>}
  </Screen>;
  if (step === 'code') return <Screen title="メールを確かめる" subtitle={mode === 'login' ? 'ログイン 2 / 2' : '本人のメールを確かめる'} blockBack={busy} onBack={() => { setCode(''); setStep('email'); }} footer={<Button busy={busy} disabled={code.length !== 6} onPress={verify}>数字を確かめる</Button>}>
    <Heading>届いた数字を、入れてね。</Heading><Text>{email} に送った6桁の数字だよ。</Text><Card><Text style={fieldStyle.label}>届いた6桁の数字</Text><TextInput accessibilityLabel="届いた6桁の数字" style={[fieldStyle.input,{textAlign:'center',fontSize:26,letterSpacing:largeText?0:10},largeText&&{minHeight:26*fontScale*1.5+28}]} value={code} onChangeText={value=>setCode(value.replace(/\D/g,'').slice(0,6))} editable={!busy} maxLength={6} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" onSubmitEditing={verify}/><ErrorLine>{error}</ErrorLine><Note>数字は、そのまま貼り付けても大丈夫。</Note></Card>
    <TextButton disabled={busy || waitLeft > 0} onPress={() => mode === 'login' ? setStep('email') : send()}>{waitLeft > 0 ? `あと${waitLeft}秒で、もう一度送れるよ` : 'もう一度送る'}</TextButton>{mode === 'login' && <Note>もう一度送るときは、パスワードを確かめるよ。</Note>}
  </Screen>;
  if (step === 'touch') return <Screen title="自分のREMORIにタッチ" subtitle="2 / 2・あと、タッチだけ" blockBack={busy} onBack={() => { setError(null); setStep(mode === 'recover' ? 'recover' : 'setup'); }} footer={<>
    <Button busy={busy} onPress={touch}>{scanning ? 'タッチを待っているよ…' : busy ? '持ち主を確かめているよ…' : 'タッチして始める'}</Button>
    {scanning && <TextButton onPress={() => scan.current?.abort()}>読み取りをやめる</TextButton>}
  </>}>
    <Heading>スマホを、自分の{'\n'}REMORIの底にかざしてね。</Heading>
    <LoginTouchGuide platform={platform ?? (Platform.OS === 'ios' ? 'ios' : 'android')} />
    <Note>持ち主を確かめてから、{'\n'}決めたパスワードで始めるよ。</Note><ErrorLine>{error}</ErrorLine>
    <TextButton disabled={busy} onPress={() => { setError(null); setStep(mode === 'recover' ? 'recover' : 'setup'); }}>パスワードを直す</TextButton>
    <TextButton disabled={busy} onPress={() => void Linking.openURL('mailto:remori.official@gmail.com')}>REMORIが手元にないときのお問い合わせ</TextButton>
  </Screen>;
  const creating = step !== 'password';
  return <Screen title={step === 'recover' ? '新しいパスワードを決める' : creating ? 'パスワードを決める' : 'パスワードを確かめる'} subtitle={creating ? needTag ? '1 / 2・次は、REMORIにタッチ' : 'あと、パスワードだけ' : 'ログイン 2 / 2'} blockBack={busy} onBack={reset} footer={<Button busy={busy} disabled={!password || (creating && !confirmation)} onPress={submitPassword}>{busy ? 'パスワードを確かめているよ…' : creating ? needTag ? '次へ・REMORIにタッチ' : 'このパスワードで始める' : 'ログインする'}</Button>}>
    <Heading>{creating ? 'きみだけの、パスワード。' : 'パスワードを入れてね。'}</Heading>
    <Note>アカウントの確認はできたよ。{'\n'}{email}</Note>
    {passwordField(creating ? '新しいパスワード' : 'パスワード', password, setPassword, creating)}
    {creating && <Note>8文字以上で、よくある言葉や数字だけは避けてね。</Note>}
    {creating && passwordField('もう一度、同じパスワード', confirmation, setConfirmation, true)}<ErrorLine>{error}</ErrorLine>
    {!creating && <TextButton disabled={busy} onPress={() => { choose('recover'); setStep('recover'); }}>パスワードを忘れた</TextButton>}
    <TextButton disabled={busy} onPress={reset}>最初からログインする</TextButton>
  </Screen>;
}

// Googleのログインのボタン：Googleの決まり（白い地・Gのロゴ・「Googleで続ける」）に合わせる（10/23 社長「Google のロゴがなかったから、それをつけてほしい」）
function GoogleButton({ onPress, disabled }: { onPress: () => void; disabled: boolean }) {
  return <Pressable tone="white" accessibilityRole="button" accessibilityLabel="Googleで続ける" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={{ minHeight: 52, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: '#747775', backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, opacity: disabled ? .5 : 1 }}>
    <Image source={require('../../assets/brands/google-g.svg')} contentFit="contain" style={{ width: 20, height: 20 }} />
    <Text style={{ flexShrink: 1, textAlign: 'center', fontSize: 16, color: '#1f1f1f' }}>Googleで続ける</Text>
  </Pressable>;
}
