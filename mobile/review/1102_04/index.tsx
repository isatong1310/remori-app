import { useMemo, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { ReviewTextScale } from '../../src/lib/text-layout';
import { ReviewMovieWords } from '../../src/features/word-review';
import { Button, Screen, Text } from '../../src/components/journey-ui';
import type { WordReview } from '../../src/lib/word-review';
import type { CallApi } from '../../src/lib/api';

// 架空の会話だけ。外部通信・認証・動画作成は行わない開発用の表示。
export function RealGapsReview() {
  const q=useLocalSearchParams<{scale?:string;top?:string;bottom?:string}>();
  const [screen,setScreen]=useState('words');
  const saved=useRef<WordReview>({version:1,state:'pending',quote:'きしゃでほっとした。',keep_quote:'自分で選んだ時間を覚えていたい。',original:{quote:'きしゃでほっとした。',keep_quote:'自分で選んだ時間を覚えていたい。'},candidates:['風車の音が心地よかった。','自分の歩幅で歩けた。'],edited:false});
  const orders=useRef(0);
  const api=useMemo(()=>(async(_path,options)=>{
    const words=options?.body as {quote:string;keep_quote:string};
    saved.current={...saved.current,...words,state:options?.method==='POST'?'confirmed':'pending'};
    if(options?.method==='POST')orders.current++;
    return {ok:true};
  }) as CallApi,[]);
  return <SafeAreaInsetsContext.Provider value={{top:Number(q.top??20),bottom:Number(q.bottom??0),left:0,right:0}}><ReviewTextScale.Provider value={Number(q.scale??1)}>
    {screen==='words'?<ReviewMovieWords api={api} pageId="fictional" initial={saved.current} done={async()=>setScreen('making')} close={()=>setScreen('home')}/>:<Screen title={screen==='making'?'思い出の動画':'ホーム・本棚'}><Text>{`動画の注文：${orders.current}`}</Text>{screen==='home'&&<Button onPress={()=>setScreen('words')}>この思い出をつづける</Button>}</Screen>}
  </ReviewTextScale.Provider></SafeAreaInsetsContext.Provider>;
}
