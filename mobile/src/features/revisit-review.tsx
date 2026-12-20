import { useCallback, useMemo, useState } from 'react';
import { Asset } from 'expo-asset';
import { StyleSheet, View } from 'react-native';
import type { CallApi } from '../lib/api';
import type { OwnerPage } from '../lib/page';
import { reviewChat, reviewInsight, reviewMedia, reviewMemory } from './talk-review';
import { PageFlow } from './page-flow';
import { HomeEntry } from './registration-views';
import { ScannedPage } from './scanned-page';
import { FullscreenVideo } from '../components/fullscreen-video';
import { TripVideo } from '../components/trip-video';
import { Screen } from '../components/journey-ui';
export const REVISIT_SCREENS=['23','23-quote','23-failed','23-video','23-fullscreen','23-collecting','after-talk'];
export function RevisitReview({initial}:{initial:string}) {
  const [closed,setClosed]=useState(false);
  const close=useCallback(()=>setClosed(true),[]);
  const api=useMemo(()=>{
    let calls=0, reads=0, binds=0;
    const view:OwnerPage={state:'owner',page:{id:'preview-only',position:3},remoriName:'リモリ',memory:{...reviewMemory,status:initial==='23-collecting'?'collecting':'served'},media:reviewMedia(),chat:[...reviewChat,{...reviewInsight,reaction:'yes'}],quote:initial==='23-quote'?'急がなくていいのが、うれしかった。':null,video:{status:'done',url:initial==='23-video'?Asset.fromModule(require('../../assets/review/video.mp4')).uri:null}};
    if(initial==='after-talk') {
      view.memory!.status='simmering';view.video={status:'queued',url:null};
      view.summary={peakMediaId:'0',peakWords:'急がなくていいのが、うれしかった。',self:{label:'寄り道の旅人',reaction:'yes',words:''},keep:'みんなと同じ歩幅で歩けたことを覚えていたい。'};
    }
    return (async(path,options)=>{
      if(initial==='after-talk') {
        if(path.endsWith('/view')) {
          reads++;
          if(reads===2)throw new Error('見本の通信切断');
          if(reads>=3)view.video={status:'done',url:Asset.fromModule(require('../../assets/review/video.mp4')).uri};
          return {...view,memory:{...view.memory}};
        }
        if(path.endsWith('/bind')) {
          binds++;if(binds===1)throw new Error('うまく結べなかったみたい。もう一度ためしてね');
          view.memory!.status='served';return {count:3,firstTime:true,trips:[]};
        }
        if(path.endsWith('/revisit')) {
          calls++;if(calls===1)throw new Error('うまく受け取れなかったよ。もう一度ためしてね');return {ok:true};
        }
      }
      if(path.endsWith('/view'))return view;
      if(path.endsWith('/revisit')){calls++;if(initial==='23-failed'&&calls===1)throw new Error('うまく受け取れなかったよ。もう一度ためしてね');if(options?.method!=='POST')throw new Error('Invalid mock method');return {ok:true};}
      throw new Error('見本では使わないAPI');
    }) as CallApi;
  },[initial]);
  if(closed)return <HomeEntry scan={()=>{}} signOut={()=>{}}/>;
  // Androidと同じ全画面の枠を、鍵を使わないローカル映像で確認する。
  if(initial==='23-fullscreen')return <ScannedPage close={close}><Screen title="海まで、寄り道" subtitle="また出会う"><View style={{height:570,backgroundColor:'#000'}}><FullscreenVideo>{()=> <View style={StyleSheet.absoluteFill}><TripVideo uri={Asset.fromModule(require('../../assets/review/video.mp4')).uri} title="海まで、寄り道"/></View>}</FullscreenVideo></View></Screen></ScannedPage>;
  return <PageFlow api={api} pageId="preview-only" userId="mock-user" email="you@example.com" home={close} signOut={close}/>;
}
