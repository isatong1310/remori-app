import type { CallApi } from './api';
import type { OwnerPage } from './page';
export type BoundTrip = { pageId:string; title:string|null; placeName:string|null; photo:string|null };
export type BindResult = { count:number; firstTime:boolean; trips:BoundTrip[] };
export type BindStage = 'ready'|'bound'|'three'|'complete';
export const afterBinding = (result:BindResult|null) => result?.firstTime && result.count===3 ? 'three' : result?.firstTime && result.count===6 ? 'complete' : 'home';
export function videoDestination(view:OwnerPage) {
  if(view.memory?.status==='served')return 'bound';
  if(view.memory?.status==='cooking')return 'talk';
  return view.video?.status==='done' && !!view.video.url ? 'ready' : 'making';
}
export const bindPage = (api:CallApi,id:string,signal?:AbortSignal) => api<BindResult>(`/api/p/${id}/bind`,{method:'POST',body:{},signal});

// 手動の確認と自動の確認を同じ1件にまとめる。閉じたら通信も次の確認も止める。
export function watchVideo(refresh:(signal:AbortSignal)=>Promise<void>, failed:(error:unknown)=>void, interval=5000) {
  const controller=new AbortController();
  let timer:ReturnType<typeof setTimeout>|undefined;
  let pending:Promise<void>|null=null;
  function schedule(){timer=setTimeout(()=>void check(),interval);}
  function check():Promise<void> {
    if(controller.signal.aborted)return Promise.resolve();
    if(pending)return pending;
    clearTimeout(timer);
    pending=Promise.resolve().then(()=>refresh(controller.signal)).catch(error=>{
      if(!controller.signal.aborted)failed(error);
    }).finally(()=>{pending=null;if(!controller.signal.aborted)schedule();});
    return pending;
  }
  schedule();
  return {check,stop(){controller.abort();clearTimeout(timer);}};
}
