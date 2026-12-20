import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Entrance } from '../components/motion';
import { Button, ErrorLine, Field, Hero, Text } from '../components/journey-ui';
import type { ChangeItem, ChangeReaction, FeedbackReason } from '../lib/talk';
import { theme as t } from '../theme';

export type AnswerChange = (key: string, reaction: ChangeReaction, words?: string, reason?: FeedbackReason) => Promise<boolean>;
const choices = [{ reaction:'yes', label:'合ってる' }, { reaction:'partly', label:'ちょっと違う' }, { reaction:'no', label:'違う' }] as const;

export function ChangeCards({ items, answer, title = '変わってきたこと（かも）' }: { items: ChangeItem[]; answer?: AnswerChange; title?: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nod, setNod] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [words, setWords] = useState('');
  const acting = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current=true; return () => { alive.current=false; }; }, []);
  async function confirm(key: string, reaction: ChangeReaction) {
    if (!answer || acting.current) return;
    acting.current=true; setBusy(key); setError(null);
    try { if (await answer(key,reaction,reaction === 'partly' && key.startsWith('note:') ? words.trim() : undefined) && alive.current) { setNod(value=>value+1); setEditing(null); setWords(''); } }
    catch (failure) { if (alive.current) setError(failure instanceof Error ? failure.message : null); }
    finally { acting.current=false; if (alive.current) setBusy(null); }
  }
  if (!items.length && !nod && !error) return null;
  return <View style={{gap:12,paddingBottom:20,borderBottomWidth:1,borderColor:t.color.line}}>
    <Text accessibilityRole="header" style={{fontSize:20,lineHeight:29}}>{title}</Text>
    {nod > 0 && <View testID="change-nod"><Hero key={nod} mood="nod" size="tiny"/></View>}
    <ErrorLine>{error}</ErrorLine>
    {items.map((item,index)=><Entrance key={item.key} index={index}><View testID={`change-${item.key}`} style={{gap:14,padding:16,borderWidth:1,borderColor:t.color.line,borderRadius:18,backgroundColor:'#fffefc'}}>
      <Text>{item.text}</Text>
      {item.reaction ? <Text accessibilityLiveRegion="polite" style={{alignSelf:'flex-start',paddingHorizontal:12,paddingVertical:6,borderRadius:8,color:t.color.muted,backgroundColor:'#fff4ef'}}>{item.reaction==='yes'?'確かめた':'ちょっと違う'}</Text> : answer && (editing === item.key ? <View style={{gap:8}}>
        <Field label="きみの言葉で、少し教えてね" value={words} onChangeText={setWords} multiline maxLength={300} editable={busy === null}/>
        <Button disabled={!words.trim() || busy !== null} busy={busy === item.key} onPress={() => void confirm(item.key, 'partly')}>この言葉で伝える</Button>
        <Button secondary disabled={busy !== null} onPress={() => { setEditing(null); setWords(''); }}>戻る</Button>
      </View> : <View style={{gap:8}}>{choices.map(choice=><Button key={choice.reaction} secondary disabled={busy!==null} busy={busy===item.key} onPress={()=> {
        if (choice.reaction === 'partly' && item.key.startsWith('note:')) { setEditing(item.key); setWords(''); }
        else void confirm(item.key,choice.reaction);
      }}>{choice.label}</Button>)}</View>)}
    </View></Entrance>)}
  </View>;
}
