import { Entrance } from '../components/motion';
import { Pressable } from '../components/feedback-pressable';
import { useEffect } from 'react';
import { useDraftState } from '../lib/flow-drafts';
import { Image } from 'expo-image';
import { StyleSheet, TextInput, View } from 'react-native';
import { Icon } from '../components/journey-ui';
import { Button, FormCard, Note, Text, TextButton, nightInput } from '../components/talk-ui';
import { useTalkNight, talkColor as c } from '../components/talk-night';
import { REACTION_LABELS, type ChatItem, type Reaction } from '../lib/chat';
import { theme as t } from '../theme';

type Insight = Extract<ChatItem,{kind:'insight'}>;
export function InsightCard({ item, disabled, onReact, onEditingChange, plain = false }: { item:Insight; disabled:boolean; onReact:(reaction:Reaction,words:string)=>void; onEditingChange?:(editing:boolean)=>void; plain?: boolean }) {
  const night = useTalkNight();
  const [revising,setRevising]=useDraftState<Reaction|null>(`insight:${item.id}:reaction`, null);
  const [words,setWords]=useDraftState(`insight:${item.id}:words`, '');
  useEffect(() => { onEditingChange?.(item.reaction === null && !!words.trim()); }, [item.reaction, words, onEditingChange]);
  useEffect(() => () => { onEditingChange?.(false); }, [onEditingChange]);
  return <Entrance style={{gap:18}}>
    <View testID="insight-card" style={[styles.ema, !!night && !plain && { paddingTop: 0, paddingHorizontal: 0, minHeight: 0 }, plain && { padding: 16, paddingHorizontal: 16, paddingTop: 16, minHeight: 0, borderWidth: 1, borderColor: night ? c.line : t.color.line, borderRadius: 14, backgroundColor: night ? c.surface : t.color.surface }]}>
      {!night && !plain && <><Image source={require('../../assets/remori/ornaments/ema-roof.svg')} contentFit="fill" style={styles.roof} />
      <View pointerEvents="none" style={styles.body} /></>}
      <Text style={styles.eyebrow}>きみって、もしかして…</Text>
      <Text accessibilityRole="header" style={styles.title}>{item.label}</Text>
      <Text style={styles.sentence}>{item.sentence}</Text>
      {!!item.inner && <><Text style={[styles.eyebrow,styles.innerTitle]}>いまのきみ</Text><Text style={[styles.sentence,{marginTop:6}]}>{item.inner}</Text></>}
    </View>
    {item.reaction !== null ? <Note>きみの答え：{REACTION_LABELS[item.reaction]}</Note> : revising ? <FormCard>
      <Text style={{fontSize:16,lineHeight:28.8}}>どこが違ったかな。{'\n'}言い直したいところだけ、聞かせて。</Text>
      <Text style={{fontSize:14,marginTop:14}}>きみの言葉で</Text>
      <TextInput accessibilityLabel="きみの言葉で" keyboardAppearance={night ? 'dark' : 'default'} multiline maxLength={300} editable={!disabled} value={words} onChangeText={setWords} placeholder="違ったところを、きみの言葉で" placeholderTextColor={night ? c.muted : t.color.muted} style={[styles.input, !!night && nightInput]} />
      <Text style={{fontSize:12,lineHeight:20.4,color:t.color.muted}}>書かなくても、このまま進めるよ。</Text>
      <TextButton disabled={disabled} onPress={()=>setRevising(null)}>答えを選び直す</TextButton>
      <Button disabled={disabled} onPress={()=>onReact(revising,words.trim())}>{words.trim() ? 'この言葉で、伝える' : '言葉を添えずに、伝える'}</Button>
    </FormCard> : <>
      <Note>決めつけじゃないよ。きみは、どう思う？</Note>
      <View style={{gap:10}}>{(['yes','partly','no'] as const).map((reaction)=><Pressable sound="select" key={reaction} accessibilityRole="button" accessibilityLabel={REACTION_LABELS[reaction]} accessibilityState={{disabled}} disabled={disabled} onPress={()=>reaction==='yes'?onReact('yes',''):setRevising(reaction)} style={[styles.choice, !!night && { backgroundColor: c.surface, borderColor: c.input },disabled&&{opacity:night?.trip ? 1 : .5}]}><Text style={{fontSize:15,lineHeight:24,flexShrink:1}}>{REACTION_LABELS[reaction]}</Text>{night ? <Text>{reaction === 'yes' ? '✓' : '→'}</Text> : <Icon name={reaction==='yes'?'check':'arrow'} />}</Pressable>)}</View>
    </>}
  </Entrance>;
}
const styles=StyleSheet.create({
  // 屋根と穴は常に56px。本文が長くなったときは下の枠だけを伸ばす。
  ema:{position:'relative',minHeight:216,paddingTop:50,paddingHorizontal:25,paddingBottom:25},roof:{position:'absolute',top:0,left:0,right:0,height:56},body:{position:'absolute',top:55,bottom:0,left:0,right:0,backgroundColor:'#fff',borderWidth:1.7,borderColor:t.color.gold,borderTopWidth:0,borderBottomLeftRadius:20,borderBottomRightRadius:20},
  eyebrow:{fontSize:12,lineHeight:20.4,color:t.color.muted,textAlign:'center',marginTop:11},title:{fontSize:24,lineHeight:38.4,marginTop:16},sentence:{fontSize:14,lineHeight:26.6,marginTop:11},innerTitle:{marginTop:18,paddingTop:14,borderTopWidth:1,borderStyle:'dashed',borderColor:t.color.line},input:{minHeight:124,padding:14,borderWidth:1.5,borderColor:t.color.input,borderRadius:12,fontFamily:t.font.ja,fontSize:16,lineHeight:24,color:t.color.ink,textAlignVertical:'top'},choice:{minHeight:48,flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingVertical:10,paddingHorizontal:18,borderWidth:1.5,borderColor:t.color.input,borderRadius:12,backgroundColor:'#fff'},
});
