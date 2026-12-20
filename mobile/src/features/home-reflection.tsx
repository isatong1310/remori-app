import { Entrance } from '../components/motion';
import { StyleSheet, View } from 'react-native';
import { Text } from '../components/ui';
import { emptyReflection, reflectionUnavailable, tripDates, type HomeReflection as Reflection } from '../lib/home';
import { theme as t } from '../theme';
import { type KizukiHome } from '../lib/talk';
import { QuestionCard } from '../components/question-card';
import { ChangeCards, type AnswerChange } from './change-cards';

export function HomeReflection({ reflection, tripCount, kizuki, answerChange }: { reflection: Reflection | null; tripCount: number; kizuki?: KizukiHome | null; answerChange?: AnswerChange }) {
  return <>
    {!!kizuki?.questions.length && <View style={s.section}><Text accessibilityRole="header" style={s.heading}>持っていった問い</Text>{kizuki.questions.map((item, i) => <QuestionCard key={`${i}:${item.question}`} item={item}/>)}</View>}
    {kizuki?.changeItems ? <ChangeCards items={kizuki.changeItems} answer={answerChange}/> : !!kizuki?.changes.length && <View style={s.section}><Text accessibilityRole="header" style={s.heading}>変わってきたこと（かも）</Text>{kizuki.changes.map((text, i) => <Text key={i}>{text}</Text>)}</View>}
    <ReflectionBody reflection={reflection} tripCount={tripCount}/>
  </>;
}
function ReflectionBody({ reflection, tripCount }: { reflection: Reflection | null; tripCount: number }) {
  if (!reflection) return <Text>{reflectionUnavailable}</Text>;
  const hasNote = reflection.tendencies.length > 0 || reflection.changes.length > 0;
  return <>
    {!!reflection.tendencies.length && <View style={s.section}><Text accessibilityRole="header" style={s.heading}>くり返し見えてきたこと</Text>{reflection.tendencies.map((item, i) => <View key={i} style={s.entry}><Text>{item.text}</Text><Text style={s.muted}>この思い出から：{item.trips.join('・')}</Text></View>)}</View>}
    {!!reflection.changes.length && <View style={s.section}><Text accessibilityRole="header" style={s.heading}>変わってきたこと</Text>{reflection.changes.map((text, i) => <Text key={i}>{text}</Text>)}</View>}
    {!hasNote && <Text>{emptyReflection(tripCount)}</Text>}
    <View style={s.timeline}><Text accessibilityRole="header" style={s.heading}>思い出ごとの、きみ</Text><Text style={s.muted}>思い出の順に、少しずつ。</Text>
      {reflection.trips.length ? reflection.trips.map((trip, i) => <Entrance index={i} key={trip.id} style={s.trip}><View style={s.line}/><View style={s.number}><Text style={{color:t.color.action,fontFamily:t.font.latin}}>{String(i+1).padStart(2,'0')}</Text></View><View style={s.words}>{trip.startDate&&<Text style={s.muted}>{tripDates({startDate:trip.startDate,endDate:null})}</Text>}<Text accessibilityRole="header" style={{fontSize:18}}>{trip.title}</Text>{!trip.revised&&<Text>{trip.text}</Text>}<Text style={s.muted}>{trip.revised ? 'きみの言い直し' : trip.reaction==='yes' ? '合ってる、と確かめたこと' : 'ちょっと違う、と答えたこと'}</Text></View></Entrance>) : <Text style={s.muted}>思い出の振り返りで「この思い出のあなた」を確かめると、ここに並ぶよ。</Text>}
    </View>
  </>;
}
const s=StyleSheet.create({section:{gap:12,paddingBottom:20,borderBottomWidth:1,borderColor:t.color.line},heading:{fontSize:20,lineHeight:29},entry:{gap:10},muted:{color:t.color.muted},timeline:{gap:10},trip:{flexDirection:'row',gap:12,paddingTop:8},line:{position:'absolute',left:15,top:38,bottom:-18,width:1,backgroundColor:'#dcc49d'},number:{width:31,height:31,borderRadius:16,borderWidth:1,borderColor:'#dcc49d',alignItems:'center',justifyContent:'center',backgroundColor:t.color.background},words:{flex:1,gap:6,paddingBottom:12}});
