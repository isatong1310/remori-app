import { ApiError, type CallApi } from './api';
import { loadHome, type HomeData } from './home';
import { parseKizuki, type ChangeReaction, type FeedbackReason, type Leaning, type KizukiHome } from './talk';
import type { BeforeAnswers } from './before-trip';

export function applyChangeReaction(data: HomeData, key: string, reaction: ChangeReaction, words?: string, reason?: FeedbackReason): HomeData {
  // 「いまのきみ」への答え（鍵は insight:<id>）
  if (key.startsWith('insight:')) {
    const insight = data.kizuki?.insight;
    if (!data.kizuki || !insight || `insight:${insight.id}` !== key) return data;
    // 「違う」の答えは、その場のきみの糸にも反映する。旅の名前や同じ文で別の旅を消さない。
    const thread = data.kizuki.thread?.map(trip => trip.id === insight.aboutId
      ? { ...trip, change: reaction !== 'yes' || trip.heavy ? null : insight.change || null } : trip);
    const connections = data.kizuki.connections?.flatMap(link => !link.id.startsWith(`${insight.id}:`) ? [link] : reaction === 'yes' ? [{...link,confirmed:true}] : []);
    return { ...data, kizuki: { ...data.kizuki, insight: { ...insight, reaction, ownWords: words ?? '', reason }, ...(thread ? { thread } : {}), ...(connections ? {connections} : {}) } };
  }
  if (key.startsWith('answer:') && data.kizuki?.comparisons) return {...data,kizuki:{...data.kizuki,comparisons:data.kizuki.comparisons.map(c=>c.key===key?{...c,reaction}:c)}};
  if (!data.kizuki?.changeItems) return data;
  const changeItems = data.kizuki.changeItems.flatMap(item => item.key !== key ? [item] : reaction === 'no' ? [] : [{ ...item, reaction, ...(words ? { text: words, ownWords: words } : {}) }]);
  return { ...data, kizuki: { ...data.kizuki, changeItems, changes: changeItems.map(item => item.text) } };
}

export async function confirmChange(api: CallApi, proof: string, key: string, reaction: ChangeReaction, signal?: AbortSignal, stale?: () => void, words?: string, reason?: FeedbackReason) {
  try {
    const result = await api<{kizuki?:unknown}>('/api/kizuki', { method:'POST', body:{ kind:'react', key, reaction, ...(words ? { words } : {}), ...(reason ? { reason } : {}) }, proof, signal });
    return { accepted:true, ...(result.kizuki?{kizuki:parseKizuki(result.kizuki)!}:{}) } as const;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error;
    // 古い候補へは再送しない。409のあとはサーバーの最新のホームを使う。
    stale?.();
    return { accepted:false, home:await loadHome(api, proof, signal) } as const;
  }
}

// 旅の前のきみ（4つから選ぶ）
export function applyBaseline(data: HomeData, answers: BeforeAnswers): HomeData {
  if (!data.kizuki) return data;
  return { ...data, kizuki: { ...data.kizuki, baseline: { ...answers, at: new Date().toISOString() } } };
}
export async function sendBaseline(api: CallApi, proof: string, answers: BeforeAnswers, signal?: AbortSignal, stale?: () => void) {
  try {
    await api('/api/kizuki', { method:'POST', body:{ kind:'baseline', answers }, proof, signal });
    return { accepted:true } as const;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error;
    stale?.();
    return { accepted:false, home:await loadHome(api, proof, signal) } as const;
  }
}

// 「いまのきみ」の問いを次の旅に持っていく（keep）か、今回はいい（skip）か
export type CarryChoice = 'keep' | 'skip';
export function applyCarry(data: HomeData, insightId: string, choice: CarryChoice, initialLeaning?: Leaning): HomeData {
  const insight = data.kizuki?.insight;
  if (!data.kizuki || !insight || insight.id !== insightId) return data;
  const question=insight.sides && ['both','neither'].includes(initialLeaning??'') ? `${insight.sides[0]}と${insight.sides[1]}に共通しているのは何だろう？` : insight.question;
  return { ...data, kizuki: { ...data.kizuki, insight: { ...insight, question, carried: choice, initialLeaning }, questions: choice === 'keep' ? [{ question, state: 'waiting' }, ...data.kizuki.questions] : data.kizuki.questions } };
}
export async function carryInsight(api: CallApi, proof: string, insightId: string, choice: CarryChoice, signal?: AbortSignal, stale?: () => void, initialLeaning?: Leaning) {
  try {
    await api('/api/kizuki', { method:'POST', body:{ kind:'carry_insight', insightId, choice, ...(initialLeaning ? {initialLeaning} : {}) }, proof, signal });
    return { accepted:true } as const;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error;
    stale?.();
    return { accepted:false, home:await loadHome(api, proof, signal) } as const;
  }
}

// 作り直しの可否と回数はサーバーで確かめる。画面から上限は変えない。
export async function retryFinding(api:CallApi,proof:string,signal?:AbortSignal):Promise<{accepted:true;kizuki:KizukiHome}> {
  const result=await api<{kizuki:unknown}>("/api/kizuki",{method:"POST",body:{kind:"retry_insight"},proof,signal});
  return {accepted:true,kizuki:parseKizuki(result.kizuki)!};
}
