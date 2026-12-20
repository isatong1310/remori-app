import { useState } from 'react';
import { View } from 'react-native';
import { Text, Button } from '../components/ui';
import type { KizukiHome } from '../lib/talk';
import type { AnswerChange } from './change-cards';
import { theme as t } from '../theme';

export function AnswerComparisons({ items, answer }: { items: NonNullable<KizukiHome['comparisons']>; answer?: AnswerChange }) {
  const [busy,setBusy]=useState<string|null>(null);
  const [error,setError]=useState('');
  async function confirm(key:string,reaction:'yes'|'partly'|'no') {
    if(busy||!answer)return;
    setBusy(key);setError('');
    try { if(!await answer(key,reaction))setError('答えを受け取れなかったよ。もう一度、試してみよう。'); }
    catch { setError('答えを受け取れなかったよ。もう一度、試してみよう。'); }
    finally { setBusy(null); }
  }
  return <View style={{gap:12}}>{items.slice(0,2).map(item=><View key={item.key} testID="answer-comparison" style={{gap:8,padding:16,borderWidth:1,borderColor:t.color.line,borderRadius:18}}>
    <Text accessibilityRole="header">前の答えと、この思い出の答え</Text>
    <Text>{item.question}</Text>
    <Text style={{color:t.color.muted}}>{item.before.title}：{item.before.answer}</Text>
    <Text>{item.after.title}：{item.after.answer}</Text>
    <Text>{item.reaction==='no'?'この比べ方は違ったんだね。変化とは決めないでおくね。':item.reaction==='partly'?'この比べ方は、まだ確かめたいところがあるね。':item.state==='changed'?'大事にしたいことが、前と変わったのかも。':item.state==='same'?'この思い出でも、大事にしたいことは同じなのかも。':'まだ、変わったかどうかは分からないね。'}</Text>
    {item.reaction ? <Text style={{color:t.color.muted}}>きみの答え：{item.reaction==='yes'?'合ってる':item.reaction==='partly'?'ちょっと違う':'違う'}</Text> : <View style={{gap:6}}>{(['yes','partly','no'] as const).map((reaction,index)=><Button key={reaction} secondary disabled={!answer||!!busy} onPress={()=>void confirm(item.key,reaction)}>{['合ってる','ちょっと違う','違う'][index]}</Button>)}</View>}
    {!!error&&busy!==item.key&&<Text accessibilityRole="alert">{error}</Text>}
  </View>)}</View>;
}
