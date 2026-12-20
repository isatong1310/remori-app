import { useMemo, useState } from 'react';
import { Asset } from 'expo-asset';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { ReviewTextScale } from '../../src/lib/text-layout';
import { VideoMaking } from '../../src/features/bind-trip';
import { MeetAgain } from '../../src/features/meet-again';
import type { Memory, OwnerPage } from '../../src/lib/page';
import type { CallApi } from '../../src/lib/api';
import { SignInFlow } from '../../src/features/sign-in';
import { RegisterTrip } from '../../src/features/register-trip';
import { JourneyReview } from '../../src/features/journey-review';
import { Intro } from '../../src/features/intro';
import { BaselineIntro } from '../../src/features/baseline-intro';
import { Conversation } from '../../src/features/conversation';
import { BooksTab } from '../../src/features/books-tab';
import { TabShell } from '../../src/features/main-tabs';
import { BookshelfNavigation } from '../../src/lib/bookshelf-navigation';
import { NotificationSettings } from '../../src/components/notification-settings';
import { NotificationConsent } from '../../src/components/notification-consent';
import { FeedbackControls } from '../../src/components/feedback-controls';
import { PushRegistration } from '../../src/lib/push-registration';
import { Button, Screen, Text } from '../../src/components/journey-ui';
import { TouchRemori } from '../../src/features/touch-remori';
import { SelfTestReview } from '../../src/features/self-test-review';
import type { HomeBook } from '../../src/lib/home';

const memory: Memory = { title: '家で過ごした誕生日', start_date: '2026-10-20', end_date: '2026-10-20', companions: 'family', companions_note: null, place_name: '家', place_lat: null, place_lng: null, mode: 'short', status: 'simmering' };
const answer = { answer: '何かをしなくても、そばにいてくれたことがうれしかった。', created_at: '2026-11-01T03:00:00Z' };
const api = (async () => ({ ok: true, revisit: answer })) as CallApi;

export function MemoriesReview() {
  const q = useLocalSearchParams<{ scene?: string; scale?: string; top?: string; bottom?: string }>();
  const [failed, setFailed] = useState(true);
  const view: OwnerPage = { state: 'owner', page: { id: 'fixture', position: 1 }, memory: { ...memory, status: 'served' }, remoriName: 'リモリ', media: [], chat: [], video: null, quote: null, revisit: q.scene === 'revisit-saved' ? answer : null };
  let content;
  if (q.scene === 'email') content = <SignInFlow preview initialStep="email" signOut={async()=>{}}/>;
  else if (q.scene === 'date' || q.scene === 'companions') content = <RegisterTrip api={api} pageId="fixture" pageLabel="01ページ" initial={memory} initialStep={q.scene === 'date'?0:1} preview done={async()=>{}}/>;
  else if (q.scene === 'media') content = <JourneyReview initial="13"/>;
  else if (q.scene === 'intro') content = <Intro done={()=>{}}/>;
  else if (q.scene === 'baseline') content = <BaselineIntro save={async()=>{}} next={async()=>{}}/>;
  else if (q.scene === 'settings') content = <Settings/>;
  else if (q.scene === 'expired') content = <SelfTestReview mode="chat"/>;
  else if (q.scene === 'touch') content = <TouchRemori api={api} userId="fixture" done={async()=>{}} back={()=>{}}/>;
  else if (q.scene?.startsWith('book')) content = <Book/>;
  else if (q.scene === 'photo-preparation' || q.scene === 'insight') content = <Talk preparing={q.scene === 'photo-preparation'}/>;
  else content = q.scene?.startsWith('revisit') ? <MeetAgain api={api} view={view} /> : <VideoMaking memory={memory} failed={failed} video={{ status: failed ? 'failed' : 'queued' }} refresh={async()=>{}} retry={async()=>{setFailed(false);}} />;
  return <SafeAreaInsetsContext.Provider value={{ top: Number(q.top ?? 20), bottom: Number(q.bottom ?? 0), left: 0, right: 0 }}><ReviewTextScale.Provider value={Number(q.scale ?? 1)}>
    {content}
  </ReviewTextScale.Provider></SafeAreaInsetsContext.Provider>;
}

function Settings() {
  const registration = useMemo(()=>{
    const values = new Map([['remori.push.choice.fixture','yes']]);
    const push = new PushRegistration({getItem:async key=>values.get(key)??null,setItem:async(key,value)=>{values.set(key,value);},removeItem:async key=>{values.delete(key);}}, {platform:'ios',permission:async()=>false,request:async()=>false,token:async()=>'fixture',dismiss:async()=>{}});
    push.setOwner('fixture'); return push;
  },[]);
  return <Screen title="じぶんの設定"><NotificationSettings userId="fixture" api={api} registration={registration}/><FeedbackControls/><NotificationConsent userId="fixture" api={api} registration={registration}/></Screen>;
}
function Book() {
  const photo = Asset.fromModule(require('../../assets/review/landscape-1.webp')).uri;
  const book: HomeBook = {id:'fixture',volume:1,pages:Array.from({length:6},(_,i)=>({id:`p${i}`,position:i+1,title:`家族の時間 ${i+1}`,status:'served',photo,placeName:'家',startDate:'2026-10-20',endDate:'2026-10-20',lat:null,lng:null}))};
  return <TabShell tab="books" select={()=>{}}><BooksTab status={{books:[book],bookCount:1,hasRemori:true,selfName:null,remoriName:'リモリ'}} scan={()=>{}} retry={()=>{}} open={()=>{}}/></TabShell>;
}
function Talk({preparing}:{preparing:boolean}) {
  const [shelf,setShelf]=useState(false);
  const media=useMemo(()=>[1,2,3].map((n)=>({id:`photo-${n}`,kind:'photo' as const,url:Asset.fromModule(require('../../assets/review/landscape-1.webp')).uri,takenAt:null,durationSec:null})),[]);
  const fake=useMemo(()=> (async(path,options)=>{
    if(path.endsWith('/prep')) {
      options?.stream?.accepted();options?.stream?.event({t:'prep',completed:2,total:3,current:3});
      await new Promise((_resolve,reject)=>options?.signal?.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true}));
    }
    return {ok:true};
  }) as CallApi,[]);
  return <BookshelfNavigation.Provider value={()=>setShelf(true)}>{shelf ? <Screen title="本棚"><Text>家で過ごした誕生日</Text><Button onPress={()=>setShelf(false)}>準備をつづける</Button></Screen> : <Conversation api={fake} userId="fixture" pageId="prep-fixture" memory={memory} media={media} initialItems={preparing?[]:[{kind:'insight',id:'fixture-insight',label:'そばにいる時間を、大切にしたのかも。',sentence:'何かをするより、家族がそばにいることがうれしかったのかも。',reaction:null}]} name="リモリ" finished={async()=>{}}/>}</BookshelfNavigation.Provider>;
}
