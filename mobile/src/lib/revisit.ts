import { ApiError, type CallApi } from './api';
export type RevisitAnswer = { answer: string; created_at: string };
export async function revisit(api:CallApi,pageId:string,answer:string,signal?:AbortSignal,requestId?:string) {
  const words=answer.trim();
  if(!words||words.length>500)throw new Error('ひとこと書いてね');
  const result=await api<{ok:boolean;revisit?:RevisitAnswer}>(`/api/p/${pageId}/revisit`,{method:'POST',body:{answer:words,...(requestId?{requestId}:{})},signal});
  if(result.ok!==true)throw new ApiError('うまく受け取れなかったよ。もう一度ためしてね',502);
  return result.revisit ?? { answer: words, created_at: new Date().toISOString() };
}
