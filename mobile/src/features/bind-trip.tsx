import { Entrance } from '../components/motion';
import { feedback } from '../lib/feedback';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Linking, StyleSheet, View, useWindowDimensions } from 'react-native';
import { RemoriKnot } from '../components/remori-knot';
import { ShelveMemory } from '../components/shelve-memory';
import { Image } from 'expo-image';
import { useBookshelfNavigation } from '../lib/bookshelf-navigation';
import { Button, ErrorLine, Heading, Hero, Note, Pouch, Screen, Steps, Text, TextButton } from '../components/journey-ui';
import { accountLinks, openAccountLink } from '../lib/account-info';
import { RemoriActor } from '../components/remori-actor';
import { TripVideo } from '../components/trip-video';
import type { CallApi } from '../lib/api';
import { afterBinding, bindPage, watchVideo, type BindResult, type BindStage, type BoundTrip } from '../lib/binding';
import { dotDate, tripTitle, type Media, type Memory, type TripSummary } from '../lib/page';
import { TripPageCard } from './trip-page-card';
import { usePageAction } from '../lib/use-action';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { useTextLayout } from '../lib/text-layout';
import { theme as t } from '../theme';
import { videoProgress, type VideoProgress } from '../lib/waiting-progress';
import { WaitingProgress } from '../components/waiting-progress';
import type { MovieInsight } from '../lib/word-review';

export function VideoMaking({memory,failed,refresh,retry,summary=null,media=[],pageLabel='',video=null,notification,deletion}:{memory:Memory;failed:boolean;refresh:(signal?:AbortSignal)=>Promise<void>;retry?:()=>Promise<void>;summary?:TripSummary|null;media?:Media[];pageLabel?:string;video?:VideoProgress|null;notification?:ReactNode;deletion?:ReactNode}) {
  const action=usePageAction();
  const showBooks = useBookshelfNavigation();
  const progress = videoProgress(video);
  const { largeText }=useTextLayout();
  const [wordsOpen,setWordsOpen]=useState(false);
  const [pollError,setPollError]=useState<string|null>(null);
  const latest=useRef(refresh),watcher=useRef<ReturnType<typeof watchVideo>|null>(null);
  useEffect(()=>{latest.current=refresh;},[refresh]);
  useEffect(()=>{
    if(failed)return;
    const watch=watchVideo(async signal=>{await latest.current(signal);if(!signal.aborted)setPollError(null);},()=>setPollError('できたか、いまは確かめられないよ。もう一度ためしてね。'));
    watcher.current=watch;
    return()=>{watch.stop();watcher.current=null;};
  },[failed]);
  return <Screen title={tripTitle(memory)} subtitle="思い出の動画" footer={<><Note>{failed ? '写真と話したことを使って、動画だけをつくり直すよ。' : '本棚に戻っても、動画づくりは続くよ。'}</Note>{failed && retry && <Button busy={action.busy} onPress={()=>void action.run(retry)}>もう一度、動画をつくる</Button>}<Button secondary={failed} onPress={() => showBooks()}>本棚に戻る</Button>{!failed && <Button secondary busy={action.busy} onPress={()=>void action.run(()=>watcher.current?.check()??refresh())}>できたか、確かめる</Button>}</>}>
    <Steps current={2}/>
    <View style={{flexDirection:largeText?'column':'row',alignItems:largeText?'flex-start':'center',gap:12}}>
      {!largeText&&<RemoriActor pose="cherish" gesture="think" width={80} height={80} decorative active={!failed}/>}
      <Text accessibilityRole="header" style={{flex:largeText?undefined:1,fontSize:22,lineHeight:33}}>{failed?'動画づくりが、止まってしまったよ。':'動画を、つくっているよ。'}</Text>
    </View>
    {!failed && <WaitingProgress ratio={progress.ratio} label={video?.status === 'queued' ? '動画づくりの順番を待っているよ' : '動画をつくっているよ'} detail={pollError ? 'つながりを確かめているよ。表示は、最後に届いた進み具合だよ。' : progress.ratio !== null && progress.ratio >= .99 ? 'できた動画を、届ける準備をしているよ。' : progress.remaining !== null ? `あと${progress.remaining}分くらい（進み具合からの目安）` : '進み具合が届いたら、あと何分くらいかも伝えるね。'} />}
    <ErrorLine>{action.error??pollError}</ErrorLine>
    {!failed && notification}
    {deletion}
    {failed?<><Text>写真と話したことは、残っているよ。{'\n'}つくり直しても進まないときは、お問い合わせで教えてね。</Text><TextButton disabled={action.busy} onPress={()=>void action.run(()=>openAccountLink(accountLinks[1], Linking.openURL))}>お問い合わせ</TextButton></>
      :null}
    {summary&&<><Button secondary onPress={()=>setWordsOpen(!wordsOpen)}>{wordsOpen?'話したことを閉じる':'話したことを見返す'}</Button>{wordsOpen&&<TripPageCard summary={summary} media={media} pageLabel={pageLabel}/>}</>}
    <Note>この画面を閉じても、大丈夫。{'\n'}REMORIにさわって、目次からこの思い出を開くと続きを見られるよ。</Note>
  </Screen>;
}
export function VideoFrame({video,poster,title,compact=false,refresh}:{video:{status:string;url:string|null}|null;poster?:string;title:string;compact?:boolean;refresh?:()=>Promise<void>}) {
  const {height,width}=useWindowDimensions();
  // 完成画面では、見出しと下の操作を含めて再生欄を見渡せる高さへ。幅を制限した時も9:16を崩さない。
  const videoWidth=Math.min(Math.min(width,430)-58,Math.min(height*(compact ? .52 : .68),620)*9/16),videoHeight=videoWidth*16/9;
  return <View style={{width:videoWidth+10,height:videoHeight+10,alignSelf:'center',borderWidth:5,borderColor:t.color.background,borderRadius:15,backgroundColor:'#000',overflow:'hidden',boxShadow:'0 4px 0 #f1e9de'}}>
    {video?.url?<TripVideo uri={video.url} title={title} refresh={refresh}/>:poster?<Image source={{uri:poster}} contentFit="contain" style={StyleSheet.absoluteFill}/>:null}
  </View>;
}
function Seal({children}:{children:string}) {return <View style={styles.seal}><Text style={{fontSize:15,lineHeight:25.5,color:t.color.action,letterSpacing:1.8}}>{children}</Text></View>;}
function TripCards({trips}:{trips:BoundTrip[]}) {
  const [width,setWidth]=useState(0);
  const {fontScale,largeText}=useTextLayout();
  const columns=fontScale>2?1:largeText?2:3;
  const cardWidth=Math.max(0,(width-10*(columns-1))/columns),photoWidth=Math.max(0,cardWidth-8);
  return <View testID="bound-trip-cards" onLayout={event=>setWidth(event.nativeEvent.layout.width)} style={styles.cards}>{width>0&&trips.map((trip,i)=><Entrance index={i} key={trip.pageId} style={[styles.card,{width:cardWidth}]}>{trip.photo?<Image source={{uri:trip.photo}} contentFit="cover" style={[styles.cardImage,{width:photoWidth,height:photoWidth*4/3}]}/>:<View style={[styles.cardImage,{width:photoWidth,height:photoWidth*4/3}]}/>}<Text style={styles.caption}>{trip.placeName??trip.title}</Text></Entrance>)}</View>;
}
export function BindTrip({api,pageId,pageLabel,memory,video,poster,summary=null,media=[],insight,refresh,initialStep='ready',initialResult=null,renderDelete}:{api:CallApi;pageId:string;pageLabel:string;memory:Memory;video:{status:string;url:string|null}|null;poster?:string;summary?:TripSummary|null;media?:Media[];insight?:MovieInsight;refresh:()=>Promise<void>;initialStep?:BindStage;initialResult?:BindResult|null;renderDelete?:(disabled:boolean)=>ReactNode}) {
  const [confirming, setConfirming] = useState(false);
  const [wordsOpen, setWordsOpen] = useState(false);
  const [boundWordsOpen, setBoundWordsOpen] = useState(false);
  const showBooks = useBookshelfNavigation();
  const [step,setStep]=useState<BindStage>(initialStep),[result,setResult]=useState(initialResult),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[tying,setTying]=useState(false);
  const pending=useRef<AbortController|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const action=usePageAction(),title=tripTitle(memory),reduced=useReducedMotion();
  useEffect(()=>()=>{pending.current?.abort();if(timer.current)clearTimeout(timer.current);},[]);
  useEffect(()=>{
    if(!tying||step!=='ready')return;
    timer.current=setTimeout(()=>{feedback('bind');setStep('bound');setBusy(false);pending.current=null;},reduced?0:900);
    return()=>{if(timer.current)clearTimeout(timer.current);};
  },[reduced,step,tying]);
  async function bind(){
    if(!confirming||pending.current||busy)return;
    const controller=new AbortController();pending.current=controller;setBusy(true);setError(null);
    try{const data=await bindPage(api,pageId,controller.signal);if(controller.signal.aborted)return;setResult(data);setTying(true);}
    catch(failure){if(!controller.signal.aborted){setError(failure instanceof Error?failure.message:'うまく結べなかったみたい。もう一度ためしてね');setBusy(false);pending.current=null;}}
  }
  function next(){const route=afterBinding(result);if(route==='home')showBooks();else setStep(route);}
  if(step==='three'&&result)return <Screen key={step} title="思い出の本" footer={<><Button busy={action.busy} onPress={()=>void action.run(refresh)}>{memory.place_name?`${memory.place_name}の思い出と、また出会う`:'この思い出と、また出会う'}</Button><Note>次に会うときは、どんな気持ちかな。</Note></>}><Heading>3つの思い出が、{'\n'}本にそろったね。</Heading><Text style={{fontSize:14,color:t.color.muted}}>結んだ、3つの思い出。</Text><TripCards trips={result.trips.slice(-3)}/><Hero mood="book" size="small"/><Pouch><Text>REMORIの底にスマホをかざして、{'\n'}どの思い出にも、また会えるよ。</Text></Pouch><ErrorLine>{action.error}</ErrorLine></Screen>;
  if(step==='complete'&&result)return <Screen key={step} title="思い出の本" footer={<><Button onPress={()=>showBooks()}>本棚を見る</Button><Note>次の本も、同じ場所に並ぶよ。</Note></>}><Heading>6つの思い出で、{'\n'}1冊が完成したよ。</Heading><Seal>結び終わり</Seal><Hero mood="book" size="small"/><TripCards trips={result.trips}/><Pouch><Text>どの思い出も、{'\n'}REMORIにさわれば、また開けるよ。</Text></Pouch></Screen>;
  if(step==='bound')return <Screen key={step} title="思い出の本" subtitle={pageLabel} footer={<><Button onPress={next}>{afterBinding(result)==='home'?'本棚を見る':'結んだ思い出を見る'}</Button><Note>「振り返る」に、きみと話した記録が並ぶよ。</Note></>}>
    <Heading>結んだよ。</Heading><ShelveMemory title={title} date={dotDate(memory.start_date)} photo={poster}/>
    {summary&&<><Button secondary onPress={()=>setBoundWordsOpen(!boundWordsOpen)}>{boundWordsOpen?'残した言葉を閉じる':'残した言葉を見る'}</Button>{boundWordsOpen&&<TripPageCard summary={summary} media={media} pageLabel={pageLabel} insight={insight}/>}</>}
  </Screen>;
  if(confirming)return <Screen key="confirm" blockBack={busy} title={title} subtitle={pageLabel} onBack={() => { if (!busy) setConfirming(false); }} footer={<><Button busy={busy} onPress={() => void bind()}>この思い出を、本に加える</Button><Button secondary disabled={busy} onPress={() => setConfirming(false)}>戻って、見直す</Button></>}>
    <Heading>本に、加えようか。</Heading>
    <Pouch><Text style={{fontSize:18,lineHeight:30}}>結んだ思い出は、あとから消せないよ。</Text><Text style={{lineHeight:26,marginTop:8}}>動画と言葉を見直してから、結んでね。</Text></Pouch><RemoriKnot active={tying} width={168}/><ErrorLine>{error}</ErrorLine>{renderDelete?.(busy)}
  </Screen>;
  return <Screen key={step} blockBack={busy} title={title} subtitle={pageLabel} footer={<><Button busy={busy} onPress={()=>setConfirming(true)}>REMORIに、結ぶ</Button><Note>動画と言葉を、確かめてから結ぼう。</Note></>}>
    <Heading>動画をつくってみたよ、見てみて</Heading>
    <VideoFrame video={video} poster={poster} title={title} compact refresh={refresh}/>
    {summary&&<>
      <Button secondary onPress={()=>setWordsOpen(!wordsOpen)}>{wordsOpen?'話した言葉を閉じる':'話した言葉を見返す'}</Button>
      {wordsOpen&&<TripPageCard summary={summary} media={media} pageLabel={pageLabel} insight={insight}/>}
    </>}
    <ErrorLine>{error}</ErrorLine>{renderDelete?.(busy)}
  </Screen>;
}
const styles=StyleSheet.create({seal:{alignSelf:'center',paddingVertical:6,paddingHorizontal:14,borderWidth:2,borderColor:t.color.action,borderRadius:8,transform:[{rotate:'-4deg'}]},cards:{flexDirection:'row',flexWrap:'wrap',gap:10},card:{borderWidth:4,borderColor:t.color.background,borderRadius:12,backgroundColor:t.color.background,overflow:'hidden',boxShadow:'0 4px 0 #f1e9de'},cardImage:{backgroundColor:t.color.warm},caption:{fontSize:12,lineHeight:20.4,textAlign:'center',paddingVertical:6,paddingHorizontal:4},thread:{height:34,marginTop:-6,flexDirection:'row',alignItems:'center',justifyContent:'center'}});
