import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { ownerEmailMemory } from '../lib/intro-memory';
import { normalizeEmail } from '../lib/owner-email';
import { useFeedbackEvent } from '../lib/feedback';
import { Button, Card, ErrorLine, Heading, Hero, Note, Screen, Text, TextButton } from '../components/ui';
import { theme } from '../theme';
import type { TagTarget } from '../lib/tag-url';
import { scanGuidance } from '../lib/scan-guidance';

export function HomeEntry({ scan, signOut, account, error }: { scan: () => void; signOut: () => void; account?: () => void; error?: string | null }) {
  // 3つのボタン（REMORIにタッチする・本を登録・REMORIを登録）は同じ動きで、どれを押せばいいか分かりにくかった（10/22 社長）。1つにまとめ、本かREMORIかはアプリが見分ける
  return <Screen subtitle="きみの思い出を、結ぶお守り" footer={<Button onPress={scan}>REMORIの底を読み取る</Button>}>
    <Heading centered>REMORIの底に、{'\n'}スマホをタッチしてね。</Heading><Hero gesture="bow" />
    <Card><Text>目次・マップ・思い出の準備は、アプリから。思い出を振り返るときは、ぼくの底にタッチしてね。</Text><Text>さわってから30分、動画や話したことを開けるよ。</Text></Card>
    <ErrorLine>{error}</ErrorLine><TextButton onPress={account??signOut}>アカウント</TextButton>
  </Screen>;
}
export function ScanView({ cancel, platform = Platform.OS }: { cancel: () => void; platform?: typeof Platform.OS }) {
  return <Screen subtitle="タッチして、つながる" onBack={cancel} footer={<Button secondary onPress={cancel}>やめる</Button>}>
    <Heading>REMORIの底に、{'\n'}スマホをかざしてね。</Heading><Hero mood="normal" />
    <Card><Text>{scanGuidance(platform)}</Text></Card>
  </Screen>;
}
export function ConfirmView({ target, email, confirm, back, busy, error }: { target: TagTarget; email: string; confirm: () => void; back: () => void; busy?: boolean; error?: string | null }) {
  const remori = target.kind === 'remori';
  return <Screen title={remori ? 'REMORIを、自分のものに' : '本を、自分のものに'} subtitle="はじめに、ひとつだけ" blockBack={busy} onBack={busy ? undefined : back} footer={<>
    <Button busy={busy} onPress={confirm}>{busy ? remori ? 'つないでいるよ…' : '本と、つないでいるよ…' : remori ? 'このREMORIを、自分のものに' : 'この本を、自分のものに'}</Button><Note>{email} でログイン中</Note>
  </>}>
    <Heading>{remori ? 'ぼくを、\nきみのものに。' : 'この本を、\nきみのものに。'}</Heading><Hero mood={remori ? 'happy' : 'book'} gesture="hop" />
    <Card><Text>{remori ? 'ぼくの底にタッチすると、きみの思い出のぜんぶと、ぼくが覚えていることが開くよ。' : 'この本は、きみしか開けなくなるよ。'}</Text></Card><ErrorLine>{error}</ErrorLine>
  </Screen>;
}
export function RegisteredView({ home }: { home: () => void }) {
  return <Screen onBack={home} title="思い出の本" subtitle="きみの本" footer={<Button onPress={home}>ホームへ</Button>}>
    <Heading>この本は、{'\n'}きみしか開けなくなるよ。</Heading><Hero mood="normal" />
    <Card><Text>REMORIにさわって、目次から思い出を選ぶと、また出会えるよ。</Text></Card>
  </Screen>;
}
export function AccessView({ kind, subject, back, signOut, email }: { kind: 'other-owner' | 'missing'; subject: TagTarget['kind']; back: () => void; signOut: () => void; email?: string }) {
  useFeedbackEvent('error', kind);
  const remori = subject === 'remori';
  const [ownerEmail, setOwnerEmail] = useState<string | null>(null);
  useEffect(() => { let alive = true; void ownerEmailMemory.read().then((value) => { if (alive) setOwnerEmail(value); }); return () => { alive = false; }; }, []);
  const otherEmail = ownerEmail && email && normalizeEmail(email) !== ownerEmail ? ownerEmail : null;
  if (kind === 'missing') return <Screen onBack={back} footer={<Button onPress={back}>ホームへ</Button>}>
    <Heading>{remori ? 'このREMORIが' : 'このページが'}{'\n'}見つからなかったよ。</Heading><Hero mood="nod" /><Card><Text>{remori ? 'REMORIの底に、もう一度タッチしてみてね。' : '目次から、もう一度思い出を選んでね。'}</Text></Card>
  </Screen>;
  // 10/23 社長：1文字ちがうメールでログインして、自分のREMORIが「ほかの人のREMORI」になり、ログインし直しても同じだった。いまのメールを大きく出す
  return <Screen title={remori ? 'このREMORIについて' : 'この本について'} subtitle="ログイン中のメールを確かめてね" onBack={back} footer={<><Button onPress={signOut}>別のメールでログイン</Button><Note>持ち主の名前や思い出は、表示しないよ。</Note></>}>
    <Heading>ログインを、見直そう。</Heading><Text>{remori ? 'このREMORI' : 'この本'}は、別のアカウントにつながっているよ。</Text>
    {!!email && <Card><Text style={{ fontSize: 12, color: theme.color.muted }}>いまログインしているメール</Text><Text style={{ fontSize: 18 }}>{email}</Text></Card>}
    <Card><Text>{remori ? '自分のREMORIなら、' : '自分の本なら、'}前に{remori ? 'REMORI' : '本'}をつないだときのメールでログインし直してね。1文字ちがうだけでも、別のアカウントになるよ。</Text>
      {otherEmail && <Text style={{ marginTop: 6 }}>この端末で前に使ったメール：{'\n'}{otherEmail}</Text>}</Card>
  </Screen>;
}
