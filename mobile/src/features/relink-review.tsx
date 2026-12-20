import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { Home } from './home';
import { homeFixture } from './home-review';
import { RelinkFlow } from './relink-flow';
import { RelinkScan, RelinkScreen } from './relink-views';
import { Button, ErrorLine } from '../components/ui';
import { createApi } from '../lib/api';
import type { RelinkTrip } from '../lib/relink';

export const RELINK_ERRORS = {
  PAGE_USED: 'このページには、もう別の旅が入っているよ。',
  OTHER_OWNER: 'このページは、ほかの人の本だよ。',
  UNLINKED: 'この本は、先にページにタッチして、自分の本にしてね。',
  NO_ROOM: 'このページを入れられる本がないよ。新しい本のページにタッチしてね。',
  MISSING: 'このページは見つからないよ。',
  NOT_OPENED: 'ぼくの底に、もう一度タッチしてね。',
  SIGNED_OUT: '先にログインしてね',
};
export const RELINK_SCREENS = ['relink-home','relink-intro','relink-list','relink-scan','relink-confirm','relink-done','relink-unknown','relink-android','relink-flow','relink-wrong-tag','relink-same-page','relink-cancel','relink-empty','relink-long', ...Object.keys(RELINK_ERRORS).map(code => `relink-error-${code}`)];
export const relinkFixture: RelinkTrip[] = [
  { id: 'old-page-1', title: '川井キャンプ場の旅', startDate: '2026-10-10', endDate: '2026-10-11', placeName: '東京・奥多摩', photo: '/review/relink-photo-1.png' },
  { id: 'old-page-2', title: '京都を歩いた日', startDate: '2026-09-27', endDate: '2026-09-28', placeName: '京都・東山', photo: '/review/relink-photo-2.png' },
  { id: 'old-page-3', title: '海まで、ふたりで。', startDate: '2026-09-18', endDate: '2026-09-19', placeName: '神奈川・鎌倉', photo: '/review/relink-photo-3.png' },
];
export function RelinkReview({ initial }: { initial: string }) {
  const [entry, setEntry] = useState(initial === 'relink-home');
  const [blocked, setBlocked] = useState<string | null>(null);
  const [requests, setRequests] = useState<unknown[]>([]);
  const mock = useMemo(() => {
    const errorCode = initial.replace('relink-error-', '') as keyof typeof RELINK_ERRORS;
    const api = createApi({ now:()=>1800000000000, auth: { getSession: async () => ({access_token:'review-token',expires_at:1800003600,user:{id:'review-only'}}), refreshSession: async () => null, unauthorized: async error => { setBlocked(error?.message ?? '先にログインしてね'); } }, fetcher: async (url, options) => {
      setRequests(previous => [...previous, {url,method:options?.method,body:JSON.parse(String(options?.body)),headers:Object.fromEntries(new Headers(options?.headers))}]);
      await new Promise(resolve => setTimeout(resolve, 300));
      if (RELINK_ERRORS[errorCode]) return new Response(JSON.stringify({error:RELINK_ERRORS[errorCode],errorCode}),{status:errorCode==='SIGNED_OUT'?401:errorCode==='OTHER_OWNER'||errorCode==='NOT_OPENED'?403:409});
      return new Response(JSON.stringify({ok:true,title:'川井キャンプ場の旅',position:initial==='relink-unknown'?null:3}));
    } });
    return { api, readProof: () => 'review-proof', scan: async (signal: AbortSignal) => {
      await new Promise(resolve => setTimeout(resolve,initial==='relink-cancel'?1000:80));
      if (signal.aborted) return null;
      return {kind:initial==='relink-wrong-tag'?'remori' as const:'page' as const,id:initial==='relink-same-page'?'old-page-1':'new-page-3'};
    } };
  },[initial]);
  const home = () => { setBlocked(null); setEntry(true); };
  const stage = initial==='relink-done'?'done':initial==='relink-scan'?'scan':initial==='relink-confirm'||initial==='relink-unknown'||initial.startsWith('relink-error-')?'confirm':['relink-list','relink-flow','relink-wrong-tag','relink-same-page','relink-cancel','relink-empty','relink-long'].includes(initial)?'list':'intro';
  const trips = initial==='relink-empty'?[]:initial==='relink-long'?relinkFixture.map(t=>({...t,title:t.title!.repeat(5),placeName:t.placeName!.repeat(4),photo:null})):relinkFixture;
  return <SafeAreaInsetsContext.Provider value={{top:44,bottom:34,left:0,right:0}}>
    <View testID="relink-review-requests" accessibilityLabel={JSON.stringify(requests)} style={{height:0}} />
    {blocked ? <RelinkScreen footer={<Button onPress={home}>ホームへ</Button>}><ErrorLine>{blocked}</ErrorLine></RelinkScreen> : entry ? <Home preview data={homeFixture} account={()=>{}} retry={()=>{}} lock={home} scan={()=>{}} relink={()=>setEntry(false)} /> : ['relink-android','relink-scan'].includes(initial) ? <RelinkScan android={initial==='relink-android'} cancel={home}/> : <RelinkFlow trips={trips} {...mock} home={home} blocked={setBlocked} initial={{stage,trip:relinkFixture[0],toPageId:'new-page-3',position:['relink-unknown','relink-flow'].includes(initial)?null:3,completed:initial==='relink-list'?['old-page-3']:[],result:{ok:true,title:'川井キャンプ場の旅',position:3}}} />}
  </SafeAreaInsetsContext.Provider>;
}
