import { useState } from 'react';
import { View } from 'react-native';
import { Button, Heading, Screen, Text, TextButton } from '../components/journey-ui';
import { RemoriActor } from '../components/remori-actor';
import { theme as t } from '../theme';

// はじめての人へ、1枚で1つの役割。詳しい操作は実際に使う場所で伝える。
type Mood = 'happy' | 'think' | 'book' | 'remember' | 'cherish';
type Tone = 'indigo' | 'wisteria' | 'amber';
const PAGES: { eyebrow: string; heading: string; body: string; mood: Mood; tone: Tone; steps?: string[] }[] = [
  { eyebrow: '埋もれる思い出の お守り', heading: 'ぼくは、REMORI。', mood: 'happy', tone: 'wisteria',
    body: '流れていく記憶を、もう一度きみのものにするために、ここにいるよ。' },
  { eyebrow: '写真を見ながら、話す', heading: '写真の先のことも、残そう。', mood: 'think', tone: 'indigo',
    body: '何を残したかったか。写真を見ながら、ぼくに話してね。うまく話さなくても大丈夫。' },
  { eyebrow: 'アプリの中の本', heading: 'ひとつの思い出が、1ページに。', mood: 'book', tone: 'indigo',
    body: '写真を選んで、話して、動画に。6つの思い出で、1冊の本になるよ。' },
  { eyebrow: '話したことから、気づく', heading: '気づいたことは、\nいっしょに確かめる。', mood: 'remember', tone: 'wisteria',
    body: 'ぼくが見つけた「きみって、もしかして」。合っているかどうかは、きみが決めてね。' },
  { eyebrow: 'はじめにやること', heading: 'さあ、最初の思い出へ。', mood: 'cherish', tone: 'amber',
    body: '話す・動画・気づきは、ぼくの底にさわってから30分だけ開くよ。',
    steps: ['ログインする', 'REMORIの底を読んで、つなぐ', '最初の思い出を登録する'] },
];

export function Intro({ done, again = false }: { done: () => void; again?: boolean }) {
  const [index, setIndex] = useState(0);
  const page = PAGES[index], last = index === PAGES.length - 1;
  const color = t.color[page.tone], backgroundColor = t.color[`${page.tone}Soft`];
  return <Screen key={index} title="REMORI" subtitle={`はじめに（${index + 1}/${PAGES.length}）`} showBook={false} onBack={index > 0 ? () => setIndex(index - 1) : again ? done : undefined}>
    <View style={{ backgroundColor, borderRadius: 24, alignItems: 'center', paddingVertical: 12, gap: 4 }}>
      <Text style={{ fontSize: 13, lineHeight: 21, color, textAlign: 'center' }}>{page.eyebrow}</Text>
      <RemoriActor pose={page.mood} width={116} height={108} gesture={page.mood === 'think' ? 'think' : 'nod'} decorative />
    </View>
    <Heading centered>{page.heading}</Heading>
    {page.steps && <View style={{ gap: 10 }}>{page.steps.map((step, i) => <View key={step} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ minWidth: 28, paddingHorizontal: 8, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor }}><Text style={{ fontSize: 14, color }}>{i + 1}</Text></View>
      <Text style={{ flex: 1, fontSize: 15, lineHeight: 25 }}>{step}</Text>
    </View>)}</View>}
    <Text style={{ textAlign: 'center', fontSize: page.steps ? 14 : 16, lineHeight: page.steps ? 24 : 28, color: page.steps ? t.color.muted : t.color.ink }}>{page.body}</Text>
    <View style={{ gap: 4 }}>
      <Button onPress={() => (last ? done() : setIndex(index + 1))}>{last ? (again ? 'とじる' : 'はじめる') : 'つぎへ'}</Button>
      {!last && <TextButton onPress={done}>{again ? 'とじる' : 'とばす'}</TextButton>}
    </View>
    <View accessible accessibilityLabel={`${PAGES.length}ページ中${index + 1}ページ目`} style={{ flexDirection: 'row', gap: 7, alignSelf: 'center' }}>
      {PAGES.map((_, i) => <View key={i} style={{ width: i === index ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: i === index ? color : t.color.line }} />)}
    </View>
  </Screen>;
}
