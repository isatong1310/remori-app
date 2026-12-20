import { useMemo, useState } from 'react';
import { Asset } from 'expo-asset';
import { createApi } from '../lib/api';
import type { ChatItem } from '../lib/chat';
import type { Memory, Media } from '../lib/page';
import { Conversation, Thinking } from './conversation';
import { Hero, Screen } from '../components/journey-ui';
import { TalkProgress } from '../components/talk-progress';

export const TALK_SCREENS = ['15','16','17','17-long','17-inner','talk-live','talk-thinking','talk-offline','talk-partial','thinking','thinking-slow','progress-0','progress-45','progress-85','progress-cross','progress-loop','progress-bound'];
export const reviewMemory:Memory = {title:'海まで、寄り道',start_date:'2026-09-14',end_date:'2026-09-14',companions:'friends',companions_note:null,place_name:'鎌倉・由比ヶ浜',place_lat:35.31,place_lng:139.54,mode:'short',status:'cooking'};
export const reviewChat:ChatItem[] = [
  {kind:'memoreat',text:'[[photo:1]]おかえり。この海、すごく気持ちよさそう。いちばん心に残っているのは、どの瞬間？'},
  {kind:'me',text:'予定を決めずに、海まで歩いたよ。'},
  {kind:'memoreat',text:'京都でも、河口湖でも、寄り道の話をしてくれたね。\nこのときは、どんな気持ちだった？'},
];
export const reviewInsight:Extract<ChatItem,{kind:'insight'}> = {kind:'insight',id:'mock-insight',label:'寄り道の先で、心がほどけたのかも。',sentence:'予定のない時間を、大切にしたかったのかもしれないね。',reaction:null};
export function reviewMedia():Media[] {return [require('../../assets/remori/normal.webp'),require('../../assets/remori/happy.webp'),require('../../assets/remori/nod.webp')].map((source,i)=>({id:String(i),url:Asset.fromModule(source).uri,kind:i===2?'video':'photo',takenAt:null,durationSec:i===2?12:null}));}
export function mockChatApi(screen:string) {
  return createApi({base:'https://mock.invalid',auth:{getSession:async()=>({access_token:'mock-not-a-key',expires_at:Date.now()/1000+3600,user:{id:'mock-user'}}),refreshSession:async()=>null,unauthorized:async()=>{}},fetcher:(async(input,init)=>{
    const path=new URL(String(input)).pathname;
    if(path.endsWith('/view'))return Response.json({state:'owner',page:{id:'preview-only',position:3},remoriName:'リモリ',memory:reviewMemory,media:reviewMedia(),chat:[...reviewChat,{kind:'memoreat',text:'回線が戻ったよ。話のつづきを聞かせて。'}],video:null,quote:null});
    if(!path.endsWith('/chat'))return Response.json({ok:true});
    if(screen==='talk-offline')throw new TypeError('Mock offline');
    const request=JSON.parse(String(init?.body));
    const encoder=new TextEncoder();
    let cancelled=false; const timers:ReturnType<typeof setTimeout>[]=[];
    return new Response(new ReadableStream({start(controller){
      const send=(event:unknown)=>{if(cancelled)return;controller.enqueue(encoder.encode(JSON.stringify(event)+'\n'));};
      timers.push(setTimeout(()=>{
        send({t:'text',v:'ゆっくり、'});
        timers.push(setTimeout(()=>{
          if(cancelled)return;
          if(screen==='talk-partial'){controller.error(new TypeError('Mock interrupted'));return;}
          if(request.kind==='reaction'){send({t:'text',v:'教えてくれて、ありがとう。'});send({t:'finished'});}
          else send({t:'text',v:'聞いているよ。'});
          send({t:'done'});controller.close();
        },1500));
      },screen==='talk-thinking'?16000:500));
      init?.signal?.addEventListener('abort',()=>{cancelled=true;timers.forEach(clearTimeout);try{controller.close();}catch{}},{once:true});
    },cancel(){cancelled=true;timers.forEach(clearTimeout);}}),{headers:{'Content-Type':'application/x-ndjson'}});
  }) as typeof fetch});
}
export function TalkReview({initial}:{initial:string}) {
  const api=useMemo(()=>mockChatApi(initial),[initial]);
  const media=useMemo(()=>reviewMedia(),[]);
  const [done,setDone]=useState(false);
  if(initial.startsWith('progress-')){
    const n=initial==='progress-0'?0:initial==='progress-45'?5:10;
    const replies:ChatItem[]=Array.from({length:n},()=>({kind:'me',text:'旅のこと'}));
    const items=initial==='progress-cross'?[...replies,reviewInsight]:['progress-loop','progress-bound'].includes(initial)?[...replies,{...reviewInsight,reaction:'yes' as const}]:replies;
    return <Screen title="旅の本"><TalkProgress items={items} finished={initial==='progress-bound'} /><Hero mood="nod" /></Screen>;
  }
  if(initial.startsWith('thinking'))return <Screen title="海まで、寄り道"><Thinking name="リモリ" slow={initial==='thinking-slow'} /></Screen>;
  const items:ChatItem[]=initial==='16'?[{kind:'memoreat',text:'[[photo:1]]夕方に並んで座ってた時間なんだね。'},{kind:'me',text:'[[photo:2]]'},{kind:'memoreat',text:'えらんだ写真のなかで、いちばん残しておきたい1枚はどれかな？[[pick]]'}]:[...reviewChat];
  if(initial.startsWith('17')) items.push({kind:'me',text:'急がなくていいのが、うれしかった。'}, {...reviewInsight,...(initial==='17-long'?{label:'道の途中で出会った景色や、いっしょにいた人の笑顔を、ゆっくり大切にしたかったのかもしれない。'}:{}),...(initial==='17-inner'?{inner:'予定どおりより、そのときの気持ちを大切にしているのかもしれないね。'}:{})});
  if(done)return <Screen title="動画をつくっているよ" />;
  return <Conversation api={api} pageId="preview-only" memory={reviewMemory} media={media} initialItems={items} name="リモリ" finished={async()=>setDone(true)} />;
}
