import { useMemo, useState } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { createApi } from '../lib/api';
import { type KizukiHome, type TalkItem, type TalkPhase } from '../lib/talk';
import { Home } from './home';
import { homeFixture } from './home-review';
import { KizukiTalk } from './kizuki-talk';

// 依頼1022_03の見本。設計書の会話例とサーバーの決まった言葉を使う。
// 本物の認証・NFC・通信には接続しない。入口は開発時のWeb reviewだけ。
const invite: TalkItem = { kind: 'remori', text: 'ねえ、ちょっと変なたとえ話してもいい？' };
const metaphor = { kind: 'remori', text: '底がすり減ったスニーカーを、旅のたびにはいていく人がいたら、どう思う？' } as const;
const offer: TalkItem = { kind: 'offer', question: '残したいのは「思い出」？ それとも「これからも同じでいたい」気持ち？', sides: ['思い出', 'これからも同じでいたい'] };
const closes = { keep: 'うん。次の旅のとき、また聞くね。', rewrite: 'きみの言葉で持っていこう。次の旅のとき、また聞くね。', skip: 'わかった。今日は、ここまで。話してくれてありがと。' };
const proof = () => 'preview-only';
function reviewApi(mode: string) {
  let phase: TalkPhase = mode === 'invite' || mode === 'start' ? 'invite' : mode === 'offer' ? 'choice' : 'metaphor';
  let items: TalkItem[] = mode === 'offer' ? [{ kind: 'remori', text: '問いを1つ作ったよ。答えは、次の旅のときでいい。' }, offer] : phase === 'invite' ? [invite] : [invite, {kind:'me',text:'いいよ'}, metaphor];
  let started = mode !== 'start', ended = false;
  const messageIds: string[] = [];
  if (mode === 'duplicate') Object.assign(globalThis, { talkFixReview: { messageIds } });
  const fetcher: typeof fetch = async (_url, init) => {
    const input = init?.body ? JSON.parse(String(init.body)) : null;
    if (!input) return Response.json(ended ? { state: 'waiting' } : started ? { state: 'active', talkId: 'preview-only', phase, items } : { state: 'ready' });
    if (input.kind === 'start') { started = true; return Response.json({ talkId: 'preview-only', phase, items }); }
    if (input.kind === 'decline' || input.kind === 'carry') {
      ended = true;
      return Response.json({ phase: input.kind === 'decline' ? 'declined' : 'done', text: input.kind === 'decline' ? 'わかった。また今度ね。' : closes[input.choice as keyof typeof closes] });
    }
    const me: TalkItem = { kind: 'me', text: input.kind === 'accept' ? 'いいよ' : input.text };
    if (mode === 'duplicate' && input.kind === 'message') {
      messageIds.push(input.clientId);
      // 最初は保存完了前のGETを再現し、再送時に保存済みの全会話を返す。
      if (messageIds.length === 1) return new Response('{"t":"text","v":"途中の返事"}\n', { headers: { 'content-type': 'application/x-ndjson' } });
      items = [...items, me, { kind: 'remori', text: '大事にする人かあ。じゃあ、そのスニーカーで、足が痛くなるとしたら？' }];
      return Response.json({ duplicate: true, phase: 'bridge', items });
    }
    const response = input.kind === 'accept' ? metaphor.text : '大事にする人かあ。じゃあ、そのスニーカーで、足が痛くなるとしたら？';
    let timer: ReturnType<typeof setTimeout> | undefined;
    const body = new ReadableStream<Uint8Array>({ start(controller) {
      const send = (event: unknown) => controller.enqueue(new TextEncoder().encode(JSON.stringify(event) + '\n\n'));
      if (mode === 'error') { send({ t: 'error', v: 'ごめんね、うまく聞き取れなかったみたい。少ししてからもう一度送ってね' }); send({t:'done'}); controller.close(); return; }
      const parts = [...response]; let index = 0;
      const next = () => {
        if (init?.signal?.aborted) { controller.close(); return; }
        if (index < parts.length) { send({ t: 'text', v: parts.slice(index,index+4).join('') }); index += 4; timer = setTimeout(next, 40); }
        else { phase = 'metaphor'; items = [...items, me, { kind: 'remori', text: response }]; send({ t: 'step', phase }); send({ t: 'done' }); controller.close(); }
      };
      timer = setTimeout(next, mode === 'thinking' ? 16000 : 120);
    }, cancel() { clearTimeout(timer); } });
    return new Response(body, { headers: { 'content-type': 'application/x-ndjson' } });
  };
  return createApi({ fetcher, auth: { getSession: async () => ({access_token:'preview-only',expires_at:9999999999,user:{id:'preview-only'}}), refreshSession: async () => null, unauthorized: async () => {} } });
}
export function KizukiReview({ initial }: { initial: string }) {
  const [screen, setScreen] = useState(initial);
  const mode = screen.replace('kizuki-', '');
  const api = useMemo(() => reviewApi(mode), [mode]);
  const home = useMemo(() => () => setScreen('kizuki-home-waiting'), []);
  const data = structuredClone(homeFixture);
  const talk: KizukiHome['talk'] = mode === 'home-waiting' ? { state: 'waiting', availableAt: '2026-10-29T15:00:00Z' } : mode === 'home-active' ? { state: 'active' } : mode === 'home-none' ? { state: 'none' } : { state: 'ready' };
  data.kizuki = { talk, questions: [
    {question:'次の旅で大事にしたいのは「しっかりする自分」？ それとも「任せられる自分」？',state:'waiting'},
    {question:'残したいのは「思い出」？ それとも「これからも同じでいたい」気持ち？',state:'asked'},
    {question:'次の旅では、決めておきたい？ それともその場にまかせたい？',state:'answered'},
  ], changes: ['前は「決めておく」寄りだったけど、最近は「その場にまかせる」寄りなのかも。'] };
  return <SafeAreaInsetsContext.Provider value={{top:44,bottom:34,left:0,right:0}}>{mode.startsWith('home-') ? <Home preview data={data} talk={() => setScreen('kizuki-start')} retry={() => {}} lock={() => {}} scan={() => {}} account={() => {}} relink={() => {}}/> : <KizukiTalk api={api} readProof={proof} home={home} blocked={home}/>}</SafeAreaInsetsContext.Provider>;
}
