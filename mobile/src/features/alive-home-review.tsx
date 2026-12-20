import { useMemo, useState } from 'react';
import { Asset } from 'expo-asset';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { HomeVisits } from '../lib/home-alive';
import type { HomeData } from '../lib/home';
import { Home } from './home';
import { KizukiReview } from './kizuki-review';

// 開発Web専用。写真はリポジトリにある動画の見本素材。通信・認証は行わない。
const photos = [require('../../assets/review/trip-1.jpeg'), require('../../assets/review/trip-2.jpeg'), require('../../assets/review/trip-3.jpeg')];
export function AliveHomeReview({ mode }: { mode: string }) {
  const [talk, setTalk] = useState(false);
  const count = Number(mode.match(/\d+/)?.[0] ?? 3);
  const visits = useMemo(() => new HomeVisits({getItem:async key=>localStorage.getItem(key),setItem:async(key,value)=>localStorage.setItem(key,value),removeItem:async key=>localStorage.removeItem(key)}), []);
  const data = useMemo<HomeData>(() => {
    const result: HomeData = {
    bookCount: 1, remoriName: 'リモリ', selfName: mode.includes('long') ? 'あいうえおかきくけこさし' : 'あおい',
    books: [{id:'alive-preview-book',volume:1,pages:Array.from({length:6},(_,i)=>({id:`preview-${i}`,position:i+1,status:i<count?'served':null,title:i<count?['海まで、寄り道','川井キャンプ場の旅','公園で、ひと休み'][i%3]:null,photo:i<count?Asset.fromModule(photos[i%3]).uri:null,startDate:null,endDate:null,lat:null,lng:null,placeName:null}))}],
    reflection: {tendencies:[],changes:[],trips:[]},
    kizuki: {talk: mode.includes('waiting')?{state:'waiting',availableAt:'2026-10-29T15:00:00Z'}:mode.includes('ready')?{state:'ready'}:{state:'none'},questions:[
      {question:'次の旅では、決めておきたい？ それともその場にまかせたい？',state:'waiting'},
      {question:'残したいのは「思い出」？ それとも「これからも同じでいたい」気持ち？',state:'asked'},
      {question:'次の旅で大事にしたいのは「しっかりする自分」？ それとも「任せられる自分」？',state:'answered'},
    ],changes:[]},
    };
    if (mode.includes('answer-')) {
      // 照合用の見本。実際の本棚APIではmemoryId・boundAtはまだ配信されていない。
      result.kizuki!.questions = [{ question: '次の旅では、決めておきたい？', state: 'answered', answeredMemoryId: 'memory-0', answeredAt: '2026-10-22T00:00:00Z' }];
      if (!mode.includes('unknown')) result.books[0].pages.forEach((page, i) => {
        page.memoryId = `memory-${i}`;
        page.boundAt = `2026-10-${22 - i}T00:00:00Z`;
      });
      if (mode.includes('mismatch')) result.kizuki!.questions[0].answeredMemoryId = 'older-memory';
    }
    return result;
  }, [count, mode]);
  if (talk) return <KizukiReview initial="kizuki-thinking"/>;
  return <SafeAreaInsetsContext.Provider value={{top:44,bottom:34,left:0,right:0}}><Home preview userId={mode.includes('other')?'alive-other':'alive-preview'} visits={visits} data={data} talk={()=>setTalk(true)} retry={()=>{}} lock={()=>{}} scan={()=>{}} account={()=>{}}/></SafeAreaInsetsContext.Provider>;
}
