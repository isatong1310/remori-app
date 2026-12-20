import { useMemo, useState } from 'react';
import { Asset } from 'expo-asset';
import { BindTrip, VideoMaking } from './bind-trip';
import { reviewMemory, reviewMedia } from './talk-review';
import type { CallApi } from '../lib/api';
import type { BindResult } from '../lib/binding';
export const VIDEO_SCREENS=['19','19-failed','19-summary','19-summary-failed','20','21','22','24','bind-three','bind-six','bind-error','video-playback'];
export function VideoReview({initial}:{initial:string}) {
  const [ready,setReady]=useState(false);
  const media=reviewMedia(),count=initial==='24'||initial==='bind-six'?6:3;
  if(initial.startsWith('19-summary'))media[0]={...media[0],url:Asset.fromModule(require('../../assets/review/landscape-1.webp')).uri};
  const result:BindResult={count,firstTime:true,trips:['京都','河口湖','鎌倉','函館','金沢','那覇'].slice(0,count).map((placeName,i)=>({pageId:String(i),title:placeName,placeName,photo:media[i%3].url}))};
  const api=useMemo(()=>{let calls=0;return (async()=>{calls++;if(initial==='bind-error'&&calls===1)throw new Error('うまく結べなかったみたい。もう一度ためしてね');return result;}) as CallApi;},[initial,count]); // eslint-disable-line react-hooks/exhaustive-deps
  const memory={...reviewMemory,status:'simmering' as const};
  if(initial.startsWith('19-summary'))return <VideoMaking memory={memory} failed={initial.endsWith('failed')} refresh={async()=>{}} media={media} pageLabel="03ページ" summary={{peakMediaId:media[0].id,peakWords:'急がなくていいのが、うれしかった。',self:{label:'寄り道の案内係',reaction:'yes',words:'みんなについていった。'},keep:'また同じ友だちと、この海を歩きたい。'}}/>;
  if(initial.startsWith('19')&&!ready)return <VideoMaking memory={memory} failed={initial==='19-failed'} refresh={async()=>setReady(true)}/>;
  return <BindTrip api={api} pageId="preview-only" pageLabel="03ページ" memory={memory} poster={media[0].url} video={{status:'done',url:initial==='video-playback'?Asset.fromModule(require('../../assets/review/video.mp4')).uri:null}} refresh={async()=>setReady(true)} initialStep={initial==='21'?'bound':initial==='22'?'three':initial==='24'?'complete':'ready'} initialResult={result}/>;
}
