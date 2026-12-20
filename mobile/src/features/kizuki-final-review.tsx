import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Asset } from 'expo-asset';
import { Text } from '../components/ui';
import { ThreadCard } from './thread-card';
import { NowCard } from './now-card';
import type { InsightView } from '../lib/talk';
import { parseKizuki } from '../lib/talk';
import { theme as t } from '../theme';
import actual from '../../review/1030_10/round-4-view.json';

const names=['港の朝','雨の高原','夕方の湖','城下町の週末','島の午後','森の昼休み'];
const photos=[require('../../assets/review/landscape-1.webp'),require('../../assets/review/landscape-2.webp'),require('../../assets/review/landscape-3.webp')];
const trips=names.map((title,i)=>({id:`t${i}`,title,date:`2026-0${i+4}-10`,heavy:false,label:null,valued:null,change:null}));
const links=[
  {id:'l1',from:'t0',to:'t1',text:'急がない時間',confirmed:true},
  {id:'l2',from:'t0',to:'t2',text:'同じ場所で、それぞれのペース',confirmed:true,corrected:true},
  {id:'l3',from:'t1',to:'t2',text:'予定のない寄り道',confirmed:false},
  {id:'l4',from:'t0',to:'t3',text:'みんなの歩きやすさ',confirmed:true,corrected:true},
  {id:'l5',from:'t2',to:'t4',text:'その場で選ぶ楽しさ',confirmed:false},
  {id:'l6',from:'t3',to:'t5',text:'もう少しここにいたい',confirmed:true},
  {id:'l7',from:'t4',to:'t5',text:'ひとりの静かな時間',confirmed:false},
];
const finding:InsightView={id:'example',createdAt:'2026-10-31',metaphor:'',meaning:'港の朝と夕方の湖では、同じ場所で別々のことを楽しめる時間が大事なのかも。',change:'',trips:['港の朝','夕方の湖'],question:'一緒の時間と別々のペースに共通しているのは何だろう？',sides:['一緒の時間','別々のペース'],reaction:'partly',carried:null,ownWords:'同じ場所にいて、急かされないのがよかった。',format:'finding'};

// 開発用Webのみ。設計例と第4回の実出力を分け、実出力には糸も写真も補わない。
export function KizukiFinalReview({mode}:{mode:string}) {
  const [retryDone,setRetryDone]=useState(false);
  const [retryError,setRetryError]=useState(false);
  const count=Number(mode.split('-')[1])||3;
  const person=(actual as {participants:{id:string;home:unknown}[]}).participants.find(p=>p.id===mode.replace('actual-',''));
  const result=person?parseKizuki(person.home):null;
  const retry=async()=>{if(!retryError){setRetryError(true);throw Error('今は作り直せなかったよ。少ししてから、もう一度確かめてね。');}setRetryDone(true);return true;};
  return <ScrollView style={{flex:1,backgroundColor:t.color.background}} contentContainerStyle={{padding:20,gap:16,maxWidth:430,width:'100%',alignSelf:'center'}}>
    <Text style={{fontSize:12,lineHeight:20,color:t.color.muted}}>{person?`第4回の実結果・${person.id}。写真は架空のメモのみ。結び目の写真は補っていない。`:'画面確認用の架空の例。写真は既存の確認用素材。'}</Text>
    {mode.startsWith('graph-')?<ThreadCard before={null} trips={trips.slice(0,count)} connections={links.filter(l=>Number(l.to.slice(1))<count)} photoOf={id=>Asset.fromModule(photos[Number(id.slice(1))%photos.length]).uri}/>:
      person?<ThreadCard before={null} trips={result?.thread??[]} connections={result?.connections??[]}/>:
      <NowCard insight={retryDone?finding:mode==='failed'?null:mode==='empty-question'?{...finding,question:'',reaction:null,ownWords:''}:finding} past={[]} boundCount={3} failed={!retryDone&&(mode==='failed'||mode==='old-failed')} retry={retry} carry={async()=>true}/>}
    <View style={{height:20}}/>
  </ScrollView>;
}
