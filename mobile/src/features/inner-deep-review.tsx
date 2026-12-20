import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '../components/ui';
import { Home } from './home';
import { homeFixture } from './home-review';
import { ThreadCard } from './thread-card';
import { NowCard } from './now-card';
import { AnswerComparisons } from './answer-comparisons';
import { QuestionPreview } from './pending-question';
import { applyCarry, applyChangeReaction } from '../lib/change-confirmation';
import { parseKizuki, type KizukiHome, type InsightView } from '../lib/talk';
import { theme as t } from '../theme';
import { RegisterTrip } from './register-trip';
import { Conversation } from './conversation';
import { mockChatApi, reviewMemory } from './talk-review';
import { openGrantMemory } from '../lib/open-grant';
import type { CallApi } from '../lib/api';
import actualResult from '../../review/1030_07/round-3-view.json';

// 開発用Webのみ。画面検証用の架空の例。API試験結果と混ぜず、通信はしない。
const names=['港の朝','雨の高原','夕方の湖','町の散歩','島の午後','冬の駅'];
const trips=names.map((title,i)=>({id:`trip-${i}`,title,date:`2026-0${i+4}-10`,heavy:false,label:null,valued:null,change:null}));
const finding:InsightView={id:'review-insight',aboutId:'trip-2',createdAt:'2026-10-30',format:'finding',metaphor:'',meaning:'港の朝では待ってもらい、夕方の湖では友だちを待っていたね。同じ速さで動くより、別のペースのまま一緒にいられることが大事なのかも。',change:'',trips:['港の朝','夕方の湖'],evidence:[{eventId:'trip-0',title:'港の朝',scene:'急かさず待つ友だちの姿を選んだ'},{eventId:'trip-2',title:'夕方の湖',scene:'釣りをする友だちの隣に腰かけた'}],sides:['一緒に動く時間','それぞれのペース'],question:'旅先で、一緒に動く時間とそれぞれのペース、どちらを大事にしたい？',reaction:null,carried:null};
const links=trips.slice(1).map((trip,i)=>({id:`review-insight:trip-0:${trip.id}`,from:'trip-0',to:trip.id,text:i%2?finding.meaning:'予定をそろえるより、その場で一緒に決めることが大事なのかも。',confirmed:i%2===0}));
const comparisons:NonNullable<KizukiHome['comparisons']>=[{key:'answer:review',question:finding.question,before:{title:'持っていくとき',answer:'一緒に動く時間'},after:{title:'夕方の湖',answer:'どっちも'},state:'changed',reaction:null}];

export function InnerDeepReview({mode}:{mode:string}) {
  const initial=useMemo(()=>({...structuredClone(homeFixture),kizuki:{talk:{state:'ready'},questions:[],changes:[],changeItems:[],insight:finding,insights:[],baseline:null,thread:trips.slice(0,3),connections:links.slice(0,2),comparisons}} as typeof homeFixture),[]);
  const [data,setData]=useState(initial);
  const [fail,setFail]=useState(mode==='retry');
  const answer=async(key:string,reaction:'yes'|'partly'|'no',words?:string,reason?:'scene'|'meaning'|'change'|'wording')=>{
    if(fail){setFail(false);throw Error('うまく届かなかったみたい。もう一度、押してみてね。');}
    setData(previous=>applyChangeReaction(previous,key,reaction,words,reason));return true;
  };
  const carry:Parameters<typeof Home>[0]['carry']=async(id,choice,leaning)=>{setData(previous=>applyCarry(previous,id,choice,leaning));return true;};
  if(mode==='register'||mode==='start')return <QuestionJourneyReview mode={mode}/>;
  if(mode==='home')return <Home data={data} preview retry={()=>{}} lock={()=>{}} answerChange={answer} carry={carry} talk={()=>{}}/>;
  if(mode.startsWith('actual-')) {
    const actual=parseKizuki(actualResult.home)!;
    return <ScrollView style={{flex:1,backgroundColor:t.color.background}} contentContainerStyle={{padding:20,gap:16}}>
      <Text style={{fontSize:12,color:t.color.muted}}>{actualResult.source}</Text>
      {mode==='actual-graph'?<ThreadCard before={null} trips={actual.thread??[]} connections={actual.connections??[]}/>:mode==='actual-comparison'?<AnswerComparisons items={actual.comparisons??[]}/>:<NowCard insight={actual.insight} past={[]} boundCount={3}/>}
    </ScrollView>;
  }
  const count=mode.startsWith('graph-')?Number(mode.slice(6)):3;
  return <ScrollView style={{flex:1,backgroundColor:t.color.background}} contentContainerStyle={{padding:20,gap:16,maxWidth:430,width:'100%',alignSelf:'center'}}>
    <Text style={{fontSize:12,color:t.color.muted}}>画面確認用・架空の例</Text>
    {mode.startsWith('graph-')?<ThreadCard before={null} trips={trips.slice(0,count)} connections={links.filter(link=>trips.slice(0,count).some(trip=>trip.id===link.to))}/>:mode==='question'?<QuestionPreview question={finding.question}/>:mode==='comparison'?<AnswerComparisons items={data.kizuki!.comparisons!} answer={answer}/>:<NowCard insight={data.kizuki?.insight} past={[]} boundCount={3} answer={(id,reaction,words,reason)=>answer(`insight:${id}`,reaction,words,reason)} carry={carry}/>}
    <View style={{height:20}}/>
  </ScrollView>;
}

function QuestionJourneyReview({mode}:{mode:string}) {
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    openGrantMemory.accept({token:'review-only',expiresAt:new Date(Date.now()+600_000).toISOString()},'inner-review');
    const timer=setTimeout(()=>setReady(true),0);
    return()=>{clearTimeout(timer);openGrantMemory.clear();};
  },[]);
  const api=useMemo(()=>{
    const chat=mockChatApi('15');
    return (async(path,options)=>path.startsWith('/api/kizuki')?{question:finding.question}:chat(path,options)) as CallApi;
  },[]);
  if(!ready)return null;
  return mode==='register'?<RegisterTrip api={api} userId="inner-review" pageId="new" pageLabel="旅の登録" initial={null} done={async()=>{}} preview/>:
    <Conversation api={api} userId="inner-review" pageId="review-page" memory={reviewMemory} media={[]} initialItems={[{kind:'memoreat',text:'おかえり。この旅で、いちばん心に残った場面を聞かせて。'}]} name="リモリ" finished={async()=>{}}/>;
}
