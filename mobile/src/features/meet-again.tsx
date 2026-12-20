import { Pressable } from '../components/feedback-pressable';
import { useEffect, useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { Platform, View } from 'react-native';
import { Button, ErrorLine, Field, Heading, Note, Pouch, Screen, Text } from '../components/journey-ui';
import { VideoFrame } from './bind-trip';
import { ChatBubble } from './conversation';
import { InsightCard } from './insight-card';
import type { CallApi } from '../lib/api';
import { dotDate, pageLabel, tripTitle, type OwnerPage } from '../lib/page';
import { TripPageCard } from './trip-page-card';
import { revisit, type RevisitAnswer } from '../lib/revisit';
import { theme as t } from '../theme';
import { useDraftState } from '../lib/flow-drafts';
import { confirmedMovieInsight } from '../lib/word-review';
import { ConversationThread } from './conversation-thread';
import { useBookshelfNavigation } from '../lib/bookshelf-navigation';
export function TalkLog({view}:{view:OwnerPage}) {
  const [open,setOpen]=useState(false);
  if(!view.chat.length)return null;
  return <View accessibilityLabel="話したこと" style={{gap:18}}>
    <Pressable accessibilityRole="button" accessibilityLabel={open?'話したことを、閉じる':'話したことを、読み返す'} accessibilityState={{expanded:open}} onPress={()=>setOpen(!open)} style={{minHeight:56,borderWidth:1.5,borderColor:t.color.action,backgroundColor:t.color.soft,borderRadius:14,padding:16,gap:12,flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><View style={{flex:1,gap:4}}><Text style={{color:t.color.action,fontSize:18}}>{open?'話したことを、閉じる':'話したことを、読み返す'}</Text><Text style={{fontSize:12,lineHeight:20,color:t.color.muted}}>REMORIとの会話を、はじめから全部</Text></View><Text style={{color:t.color.action,fontSize:24}}>{open?'−':'›'}</Text></Pressable>
    {open&&view.chat.map((item,i)=>item.kind==='insight'?<InsightCard key={item.id} item={item} disabled onReact={()=>{}}/>:<ChatBubble key={i} item={item} media={view.media} name={view.remoriName??'リモリ'}/>)}
  </View>;
}
export function MeetAgain({api,view,refresh}:{api:CallApi;view:OwnerPage;refresh?:()=>Promise<void>}) {
  const showBooks = useBookshelfNavigation();
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [answer,setAnswer]=useDraftState(`revisit:${view.page.id}`, ''),[busy,setBusy]=useState(false),[saved,setSaved]=useDraftState<RevisitAnswer|null>(`revisit:${view.page.id}:saved`, null),[error,setError]=useState<string|null>(null);
  const [submission,setSubmission]=useDraftState<{answer:string;requestId:string}|null>(`revisit:${view.page.id}:submission`,null);
  const response=view.revisit??saved;
  const done=!!response;
  const pending=useRef<AbortController|null>(null);
  useEffect(()=>()=>{pending.current?.abort();},[]);
  const memory=view.memory;
  if(!memory)return null;
  async function send(){
    if(pending.current||done||!answer.trim())return;
    // 返事だけ届かなかったときも、同じ一言を二度残さない。言い直したら別の送信にする。
    const packet=submission?.answer===answer.trim()?submission:{answer:answer.trim(),requestId:randomUUID()};
    setSubmission(packet);
    const controller=new AbortController();pending.current=controller;setBusy(true);setError(null);
    try{const result=await revisit(api,view.page.id,packet.answer,controller.signal,packet.requestId);if(!controller.signal.aborted){setSaved(result);setAnswer('');setSubmission(null);}}
    catch(failure){if(!controller.signal.aborted)setError(failure instanceof Error?failure.message:'うまく受け取れなかったよ。もう一度ためしてね');}
    finally{if(!controller.signal.aborted){pending.current=null;setBusy(false);}}
  }
  return <Screen blockBack={busy || (Platform.OS === 'android' && !done && !!answer.trim())} title={tripTitle(memory)} subtitle="また出会う" footer={done?<Button onPress={()=>showBooks()}>本棚に戻る</Button>:<><Button sound="send" busy={busy} disabled={!answer.trim()} onPress={()=>void send()}>今の気持ちを、話す</Button><Note>いまは話さず、本に戻っても大丈夫。</Note></>}>
    <Heading>おかえり。</Heading><Text style={{fontSize:15,lineHeight:27,color:t.color.muted}}>{[dotDate(memory.start_date),memory.place_name].filter(Boolean).join('　')}</Text>
    <VideoFrame video={view.video} poster={view.media.find(item=>item.kind==='photo')?.url} title={tripTitle(memory)} compact refresh={refresh}/>
    <Pouch>{done?<Text style={{lineHeight:28.8}}>聞かせてくれて、ありがとう。{'\n'}次の思い出を話すとき、この答えも思い出すね。</Text>:<><Text style={{fontSize:16,lineHeight:28.8,color:t.color.muted}}>{view.quote?`あのとき、「${view.quote}」と話していたね。`:'ぼくから、ひとつだけ。'}</Text><Text style={{fontSize:18}}>今見返して、どう？</Text></>}</Pouch>
    {response?<Pouch><Text>答えた日：{new Date(response.created_at).toLocaleDateString('ja-JP')}</Text><Text style={{lineHeight:28.8}}>{response.answer}</Text></Pouch>:<Field label="いまの気持ち" multiline numberOfLines={3} maxLength={500} value={answer} onChangeText={setAnswer} editable={!busy} placeholder="思いついたことを、ひとこと。" style={{minHeight:110,textAlignVertical:'top'}}/>}
    <ErrorLine>{error}</ErrorLine>
    <ConversationThread items={view.chat} media={view.media}/>
    {view.summary && <View style={{ gap: 10 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="場面・返事・残す言葉" accessibilityState={{ expanded: summaryOpen }} onPress={() => setSummaryOpen(!summaryOpen)} style={{ minHeight: 48, padding: 12, borderWidth: 1, borderColor: t.color.wisteria, borderRadius: 14, backgroundColor: t.color.wisteriaSoft }}><Text style={{ color: t.color.wisteria }}>場面・返事・残す言葉　{summaryOpen ? '−' : '＋'}</Text></Pressable>
      {summaryOpen && <TripPageCard summary={view.summary} media={view.media} pageLabel={pageLabel(view.page.position)} insight={confirmedMovieInsight(view.chat)}/>}
    </View>}
    <TalkLog view={view}/>
  </Screen>;
}
