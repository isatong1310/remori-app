import { useMemo, useState } from 'react';
import { Asset } from 'expo-asset';
import { ApiError, type CallApi, networkMessage } from '../lib/api';
import { emptyDraft, type Draft, type LocalMedia } from '../lib/collection';
import type { MediaDevice } from '../lib/media-device-types';
import type { Memory, OwnerPage } from '../lib/page';
import { CodeBook, LaterStage, LoosePage, NameRemori, PageFlow, WaitingForTrip } from './page-flow';
import { RegisterTrip } from './register-trip';
import { CollectMedia } from './collect-media';
const memory:Memory = {title:'海まで、寄り道',start_date:'2026-09-14',end_date:'2026-09-14',companions:'friends',companions_note:null,place_name:'鎌倉・由比ヶ浜',place_lat:35.31,place_lng:139.54,mode:'short',status:'collecting'};
function fixture(initial:string) {
  const pictures = [require('../../assets/remori/normal.webp'),require('../../assets/remori/happy.webp'),require('../../assets/remori/nod.webp')].map((source) => Asset.fromModule(source).uri);
  const page:OwnerPage = {state:'owner',page:{id:'preview-only',position:3},remoriName:'リモリ',memory:{...memory},media:initial === '13' ? pictures.map((url,i) => ({id:String(i),url,kind:i===2?'video':'photo',takenAt:i===1?null:`2026-10-10T0${i+1}:00:00Z`,durationSec:i===2?12:null})) : [],chat:[],video:null,quote:null};
  // 写真一覧の上限を、前後で同じ写真・同じ10枚にして測る。
  if (initial === '13-full') {
    const photos = [require('../../assets/review/landscape-1.webp'), require('../../assets/review/landscape-2.webp'), require('../../assets/review/landscape-3.webp')];
    page.media = Array.from({ length: 10 }, (_, i) => ({ id: `full-${i}`, url: Asset.fromModule(photos[i % photos.length]).uri, kind: 'photo', takenAt: `2026-10-10T01:${String(i).padStart(2, '0')}:00Z`, durationSec: null }));
  }
  const local:LocalMedia = {key:'local-preview',uri:pictures[0],name:'photo.webp',size:100,contentType:'image/webp',kind:'photo',takenAt:null,durationSec:null};
  let saved:Draft = emptyDraft(), delivered = false, fail = initial === 'media-offline';
  const api = (async (path:string,options:Parameters<CallApi>[1] = {}) => {
    if (path === '/api/geocode') return {results:[{name:'鎌倉・由比ヶ浜',detail:'神奈川県 鎌倉市',lat:35.31,lng:139.54}]};
    if (path === '/api/geocode/reverse') return {name:'鎌倉・由比ヶ浜'};
    if (path.endsWith('/uploads')) return {uploads:[{path:'memory/mock-photo.webp',signedUrl:'https://mock.invalid/never-requested'}]};
    if (path.endsWith('/media') && options.method === 'POST') { if (!delivered) throw new ApiError('ファイルの情報がおかしいみたい',400); if (!page.media.length) page.media.push({id:'mock-photo',kind:'photo',url:pictures[0],takenAt:null,durationSec:null}); }
    if (path.endsWith('/media') && options.method === 'PATCH') { const order = (options.body as {order:string[]}).order; page.media = order.map((id) => page.media.find((x) => x.id === id)!); }
    if (path.endsWith('/media') && options.method === 'DELETE') page.media = page.media.filter((x) => x.id !== (options.body as {id:string}).id);
    if (path.endsWith('/status')) page.memory!.status = (options.body as {to:Memory['status']}).to;
    if (path.endsWith('/view')) return {...page,media:[...page.media]};
    return {ok:true};
  }) as CallApi;
  const device:MediaDevice = {load:async () => saved,save:async (next) => {saved=next;},pick:async () => ({items:[local],messages:[]}),put:async () => {if (fail) {fail=false;throw new Error(networkMessage);} delivered=true;},discard:async () => {}};
  return {api,device,page};
}
export const journeyScreens = ['04','05','08','09','10','11','12','wait','13','13-full','13e','media-offline','scan-owner'];
export function JourneyReview({initial}:{initial:string}) {
  const [screen,setScreen] = useState(initial), [editing,setEditing] = useState(false);
  const mock = useMemo(() => fixture(initial),[initial]);
  const done = async () => {setEditing(false);setScreen('wait');};
  if (screen === 'later') return <LaterStage memory={memory} />;
  if (screen === 'scan-owner') return <PageFlow pageId="preview-only" userId="mock-user" email="you@example.com" api={mock.api} home={() => setScreen('13e')} signOut={() => {}} />;
  if (['09','10','11','12'].includes(screen) || editing) return <RegisterTrip api={mock.api} pageId="preview-only" pageLabel="03ページ" initial={screen === '09' ? null : memory} initialStep={editing?0:Number(screen)-9} done={done} cancel={editing?() => setEditing(false):undefined} preview />;
  if (screen === '05') return <NameRemori api={mock.api} done={done} />;
  if (screen === '04') return <CodeBook api={mock.api} pageId="preview-only" email="you@example.com" done={done} />;
  if (screen === '08') return <LoosePage api={mock.api} pageId="preview-only" done={done} />;
  if (screen === 'wait') return <WaitingForTrip api={mock.api} pageId="preview-only" memory={memory} refresh={async () => setScreen('13e')} edit={() => setEditing(true)} />;
  return <CollectMedia api={mock.api} pageId="preview-only" userId="mock-user" memory={memory} media={mock.page.media} edit={() => setEditing(true)} refresh={async () => setScreen('later')} device={mock.device} />;
}
