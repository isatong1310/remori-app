import { useMemo, useState } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { createApi } from '../lib/api';
import { applyChangeReaction, confirmChange } from '../lib/change-confirmation';
import { type HomeData } from '../lib/home';
import { type OwnerPage } from '../lib/page';
import { SelfNamePrompts } from '../lib/self-name';
import { AccountSettings } from './account';
import { type AnswerChange } from './change-cards';
import { Home } from './home';
import { homeFixture } from './home-review';
import { PageFlow } from './page-flow';
import { SelfNameGate } from './self-name';

// 開発時のWeb見本専用。本物のログイン・API・NFCには接続しない。
const changeText='前は「決めておく」寄りだったけど、最近は「その場にまかせる」寄りなのかも。';
function fixture():HomeData {
  return {...structuredClone(homeFixture),remoriName:'リモリ',selfName:null,kizuki:{talk:{state:'none'},questions:[],changes:[changeText],changeItems:[{key:'preview-change',text:changeText,reaction:null}]}};
}
function reviewServer(mode:string) {
  let home=mode==='persist' && localStorage.getItem('name-changes-server') ? JSON.parse(localStorage.getItem('name-changes-server')!) as HomeData : fixture();
  if(mode.startsWith('changes')||mode==='persist') home.selfName='あおい';
  if(mode==='unnamed')home.remoriName=null;
  let remoriName:string|null=null;
  const calls:{path:string;body:unknown;proof:string|null;bearer:string|null}[]=[];
  Object.assign(globalThis,{nameChangesReview:{calls}});
  const api=createApi({auth:{getSession:async()=>({access_token:'preview-only',expires_at:9999999999,user:{id:'preview-only'}}),refreshSession:async()=>null,unauthorized:async()=>{}},fetcher:async(url,init)=>{
    const path=new URL(String(url)).pathname,body=init?.body?JSON.parse(String(init.body)):null,headers=new Headers(init?.headers);
    calls.push({path,body,proof:headers.get('x-remori-open'),bearer:headers.get('authorization')});
    if(path==='/api/home') return Response.json(home);
    if(path==='/api/owner/status') return Response.json({...home,hasRemori:true});
    if(path==='/api/p/preview/view') return Response.json({state:'owner',page:{id:'preview',position:1},remoriName,memory:null,media:[],chat:[],video:null,quote:null} satisfies OwnerPage);
    if(path==='/api/owner/name') {remoriName=body.name;return Response.json({ok:true});}
    if(path==='/api/owner/self-name') {
      await new Promise(resolve=>setTimeout(resolve,180));
      if(mode==='name-error')return Response.json({error:'12文字までの名前で、教えてね。'},{status:400});
      home={...home,selfName:body.name};return Response.json({ok:true});
    }
    if(path==='/api/kizuki') {
      await new Promise(resolve=>setTimeout(resolve,180));
      if(mode==='changes-error')return Response.json({error:'入力がおかしいみたい'},{status:400});
      if(mode==='changes-stale') {
        home=applyChangeReaction(home,'preview-change','no');
        return Response.json({error:'その気づきは、もう新しくなっているみたい。ホームを開き直してね'},{status:409});
      }
      home=applyChangeReaction(home,body.key,body.reaction);
      if(mode==='persist')localStorage.setItem('name-changes-server',JSON.stringify(home));
      return Response.json({ok:true});
    }
    throw new Error(`見本にない通信: ${path}`);
  }});
  return {api,initial:home};
}
export function NameChangesReview({initial}:{initial:string}) {
  const mode=initial.replace('name-changes-','');
  const server=useMemo(()=>reviewServer(mode),[mode]);
  const [data,setData]=useState<HomeData|null>(server.initial);
  const [account,setAccount]=useState(mode==='account');
  const prompts=useMemo(()=>new SelfNamePrompts({getItem:async key=>localStorage.getItem(key),setItem:async(key,value)=>localStorage.setItem(key,value),removeItem:async key=>localStorage.removeItem(key)}),[]);
  const refresh=async()=>setData(await server.api<HomeData>('/api/home',{proof:'preview-proof'}));
  const answer:AnswerChange=async(key,reaction)=>{
    const result=await confirmChange(server.api,'preview-proof',key,reaction,undefined,()=>setData(null));
    if(result.accepted)setData(current=>current?applyChangeReaction(current,key,reaction):current);
    else setData(result.home);
    return result.accepted;
  };
  const home=<Home preview data={data} answerChange={answer} retry={()=>void refresh()} lock={()=>{}} scan={()=>{}} account={()=>setAccount(true)}/>;
  return <SafeAreaInsetsContext.Provider value={{top:44,bottom:34,left:0,right:0}}>
    {account?<AccountSettings api={server.api} email="you@example.com" back={()=>{setAccount(false);void refresh();}} remove={()=>{}} logout={async()=>{}}/>:
      mode==='setup'?<PageFlow pageId="preview" userId="preview-only" api={server.api} email="you@example.com" home={()=>{}} signOut={()=>{}}/>:
        <SelfNameGate api={server.api} userId={mode==='other-owner'?'preview-other':'preview-only'} prompts={prompts} remoriName={data?.remoriName??null} selfName={data?.selfName} saved={name=>setData(current=>current?{...current,selfName:name}:current)}>{home}</SelfNameGate>}
  </SafeAreaInsetsContext.Provider>;
}
