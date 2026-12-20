import test from 'node:test';
import assert from 'node:assert/strict';
import { readChatStream, type ChatEvent } from '../src/lib/ndjson';
import { chatContent, talkProgress, CHAT_DISCONNECTED, type ChatItem } from '../src/lib/chat';
import { ChatSession, type ChatDraft } from '../src/lib/chat-session';
import { ApiError, type CallApi } from '../src/lib/api';
const encoder = new TextEncoder();
const initial:ChatItem[] = [{kind:'memoreat',text:'どんな旅だった？'}];
function bytes(parts:Uint8Array[]) { return new ReadableStream<Uint8Array>({start(controller){parts.forEach((part)=>controller.enqueue(part));controller.close();}}); }
test('日本語と絵文字を1byteずつ受信し、CRLF・複数行・最後の改行なしを読む',async()=>{
  const events:ChatEvent[]=[{t:'text',v:'海で🙂'},{t:'insight',id:'i',label:'寄り道',sentence:'うれしかった。',inner:'いまのきみ'},{t:'finished'},{t:'done'}];
  const encoded=encoder.encode('\r\n'+events.map((event)=>JSON.stringify(event)).join('\r\n'));
  const seen:ChatEvent[]=[];await readChatStream(bytes([...encoded].map((b)=>Uint8Array.of(b))),(event)=>seen.push(event));assert.deepEqual(seen,events);
});
test('doneのない切断・不正JSON・不正イベントを成功としない',async()=>{
  for(const text of ['{"t":"text","v":"途中"}\n','not json\n','{"t":"text","v":1}\n','{"t":"insight","id":"x"}\n'])await assert.rejects(readChatStream(bytes([encoder.encode(text)]),()=>{}));
});
test('写真の番号・pick・書きかけを見せず、範囲外の写真を参照しない',()=>{
  assert.deepEqual(chatContent('[[photo:2]] この海。[[pick]]',3),{photo:2,pick:true,choices:[],words:'この海。'});
  // 答えのきっかけ（1問ずつのカード）：3つまで・20字まで。本文には出さない
  assert.deepEqual(chatContent('だれと見た？[[choices:友だちと|ひとりで| 家族と |'+'あ'.repeat(21)+']]',3),{photo:null,pick:false,choices:['友だちと','ひとりで','家族と'],words:'だれと見た？'});
  assert.equal(chatContent('どうだった？[[choices:たのし',3).words,'どうだった？');
  assert.equal(chatContent('ことば[[pho',3).words,'ことば');assert.equal(chatContent('[[photo:0]]',3).photo,null);assert.equal(chatContent('[[photo:4]]',3).photo,null);
  assert.equal(chatContent('[[pick]',3).words,'');
});
test('紐の6状態・上限・交差・輪・結び目',()=>{
  const replies=(n:number):ChatItem[]=>Array.from({length:n},()=>({kind:'me',text:'話'}));
  const card:ChatItem={kind:'insight',id:'i',label:'旅',sentence:'文',reaction:null};
  assert.equal(talkProgress([]).ratio,0);assert.equal(Math.round(talkProgress(replies(3)).ratio*100),43);assert.equal(talkProgress(replies(30)).ratio,.85);
  assert.equal(talkProgress([card]).stage,'cross');assert.equal(talkProgress([card]).ratio,.9);
  assert.equal(talkProgress([{...card,reaction:'yes'}]).stage,'loop');assert.equal(talkProgress([{...card,reaction:'yes'}]).ratio,.97);assert.equal(talkProgress([],true).stage,'bound');assert.equal(talkProgress([],true).ratio,1);
});
function fixture(api:CallApi,items=initial,finished=async()=>{}) { return new ChatSession({api,pageId:'page1',mediaCount:2,initial:items,finished}); }
test('返事の音は最初の本文で1回、同時に届く複数チャンクとカードでは重ならない', async () => {
  let replies = 0;
  const api = (async (_path, options) => {
    options!.stream!.accepted();
    for (const v of ['', '海で、', 'どうだった？']) options!.stream!.event({t:'text',v});
    options!.stream!.event({t:'insight',id:'reply-card',label:'旅',sentence:'言葉',inner:'気持ち'});
    options!.stream!.event({t:'done'});
  }) as CallApi;
  const session = new ChatSession({api,pageId:'page1',mediaCount:2,initial,finished:async()=>{},onReplyStarted:()=>{replies++;}});
  session.setInput('海へ'); await session.send(); assert.equal(replies,1); session.dispose();
});
test('POSTの応答を待つ前に入力を空け、発言を出す。連打では一度だけ送る',async()=>{
  let release!:()=>void, calls=0;
  const gate=new Promise<void>((resolve)=>{release=resolve;});
  const session=fixture((async(_path,options)=>{calls++;await gate;options!.stream!.accepted();options!.stream!.event({t:'text',v:'聞いているよ。'});options!.stream!.event({t:'done'});}) as CallApi);
  session.setInput(' 海へ行った。 ');const sending=session.send();
  assert.equal(session.getSnapshot().input,'');assert.deepEqual(session.getSnapshot().items.at(-1),{kind:'me',text:'海へ行った。'});assert.equal(session.getSnapshot().busy,true);
  await session.send();assert.equal(calls,1);release();await sending;assert.equal(session.getSnapshot().draft,'');assert.equal(session.getSnapshot().items.at(-1)?.kind,'memoreat');session.dispose();
});
test('受理前に失敗したら発言を取り消して入力を戻す',async()=>{
  const session=fixture((async()=>{throw new TypeError('offline');}) as CallApi);session.setInput('残したい言葉');await session.send();assert.equal(session.getSnapshot().input,'残したい言葉');assert.deepEqual(session.getSnapshot().items,initial);assert.equal(session.getSnapshot().error,CHAT_DISCONNECTED);session.dispose();
});
test('受理後の切断は発言と届いた本文を残し、保存済みの会話を読み直せる',async()=>{
  const final:ChatItem[]=[...initial,{kind:'me',text:'海へ'},{kind:'memoreat',text:'海で、どんな気持ちだった？'}];
  const session=fixture((async(path,options)=>{
    if(path.endsWith('/view'))return {state:'owner',memory:{status:'cooking'},chat:final};
    options!.stream!.accepted();options!.stream!.event({t:'text',v:'海で、'});throw new TypeError('cut');
  }) as CallApi);session.setInput('海へ');await session.send();assert.equal(session.getSnapshot().input,'');assert.equal(session.getSnapshot().items.length,3);assert.equal((session.getSnapshot().items[2] as {text:string}).text,'海で、');await session.reload();assert.deepEqual(session.getSnapshot().items,final);assert.equal(session.getSnapshot().error,null);session.dispose();
});
test('写真は触った番号と書きかけを送り、失敗しても入力に命令を見せない',async()=>{
  let body:unknown;
  const session=fixture((async(_path,options)=>{body=options!.body;throw new ApiError('failed',500);}) as CallApi,[{kind:'memoreat',text:'どれかな？[[pick]]'}]);
  session.setInput('この時間');await session.pick(3);assert.equal(body,undefined);await session.pick(2);assert.deepEqual(body,{kind:'message',text:'[[photo:2]] この時間',wordReview:1});assert.equal(session.getSnapshot().input,'この時間');assert.equal(session.getSnapshot().items.length,1);session.dispose();
});
test('会話の途中でも場面を添え、選び直した場面と本人の言葉を送信時に一緒に渡す', async () => {
  const bodies: unknown[] = [];
  const session = fixture((async (_path, options) => { bodies.push(options!.body); options!.stream!.accepted(); }) as CallApi);
  session.setInput('窓から見えた色を覚えていたい');
  session.selectPhoto(1); session.selectPhoto(2); session.selectPhoto(99);
  assert.equal(bodies.length, 0);
  assert.equal(session.getSnapshot().selectedPhoto, 2);
  assert.equal(session.getSnapshot().input, '窓から見えた色を覚えていたい');
  await session.send();
  assert.deepEqual(bodies, [{ kind: 'message', text: '[[photo:2]] 窓から見えた色を覚えていたい', wordReview: 1 }]);
  assert.equal(session.getSnapshot().selectedPhoto, null);
  session.dispose();
});
test('場面だけでも明示送信でき、添付を外しても書きかけは消えない', async () => {
  const bodies: unknown[] = [];
  const session = fixture((async (_path, options) => { bodies.push(options!.body); options!.stream!.accepted(); }) as CallApi);
  session.setInput('書きかけ'); session.selectPhoto(1); session.selectPhoto(null);
  assert.equal(session.getSnapshot().input, '書きかけ');
  session.setInput(''); session.selectPhoto(2); await session.send();
  assert.deepEqual(bodies, [{ kind: 'message', text: '[[photo:2]]', wordReview: 1 }]);
  session.dispose();
});
test('添えた場面は送信失敗後も残り、記録済みの照合後は二重に送らない', async () => {
  let posts = 0;
  const draft: ChatDraft = { input: '' };
  const session = new ChatSession({ api: (async (path, options) => {
    if (path.endsWith('/view')) return { state: 'owner', memory: { status: 'cooking' }, chat: [...initial, { kind: 'me', text: '[[photo:1]] この場面' }] };
    posts++; throw new TypeError('response lost');
  }) as CallApi, pageId: 'page1', mediaCount: 2, initial, draft, finished: async () => {} });
  session.setInput('この場面'); session.selectPhoto(1); await session.send();
  assert.equal(session.getSnapshot().input, 'この場面');
  assert.equal(session.getSnapshot().selectedPhoto, 1);
  session.selectPhoto(2); await session.send(); assert.equal(posts, 1);
  assert.equal(session.getSnapshot().selectedPhoto, 1);
  await session.reload();
  assert.equal(session.getSnapshot().selectedPhoto, null);
  assert.equal(draft.selectedPhoto, null);
  await session.send(); assert.equal(posts, 1);
  session.dispose();
});
test('場面を選んだ書きかけは再開時も残り、送信済みの場面は再添付しない', async () => {
  const draft: ChatDraft = { input: 'この場面', selectedPhoto: 2 };
  const api = (async () => {}) as CallApi;
  const session = new ChatSession({ api, pageId: 'p', mediaCount: 2, initial, draft, finished: async () => {} });
  assert.equal(session.getSnapshot().selectedPhoto, 2); session.dispose();
  draft.pending = { text: '[[photo:2]] この場面', input: 'この場面', selectedPhoto: 2, beforeLength: 1 };
  const reopened = new ChatSession({ api, pageId: 'p', mediaCount: 2, initial: [...initial, { kind: 'me', text: '[[photo:2]] この場面' }], draft, finished: async () => {} });
  assert.equal(reopened.getSnapshot().selectedPhoto, null);
  assert.equal(reopened.getSnapshot().input, ''); reopened.dispose();
});
test('はじめてはprepを待ってstart。写真を見られないとchatを呼ばない',async()=>{
  const calls:string[]=[];const session=fixture((async(path,options)=>{calls.push(path);if(path.endsWith('/prep'))return {ok:true};options!.stream!.accepted();options!.stream!.event({t:'text',v:'おかえり。'});}) as CallApi,[]);
  await session.start();assert.deepEqual(calls,['/api/p/page1/prep','/api/p/page1/chat']);assert.equal(session.getSnapshot().preparing,false);session.dispose();
  const broken=fixture((async(path)=>{assert.ok(path.endsWith('/prep'));throw new Error('offline');}) as CallApi,[]);await broken.start();assert.match(broken.getSnapshot().error!,/写真を/);broken.dispose();
});
test('finishedのあと1800msで遷移し、画面を閉じたらタイマーと送信を取り消す',async()=>{
  const timers:{action:()=>void;ms:number;cancelled:boolean}[]=[];let moved=0;
  const session=new ChatSession({api:(async(_path,options)=>{options!.stream!.accepted();options!.stream!.event({t:'finished'});options!.stream!.event({t:'done'});}) as CallApi,pageId:'p',mediaCount:0,initial,finished:async()=>{moved++;},clock:{set:(action,ms)=>{const entry={action,ms,cancelled:false};timers.push(entry);return entry as unknown as ReturnType<typeof setTimeout>;},clear:(value)=>{(value as unknown as typeof timers[number]).cancelled=true;}}});
  session.setInput('覚えていたい');await session.send();assert.equal(session.getSnapshot().finished,true);const finish=timers.find((x)=>x.ms===1800)!;finish.action();assert.equal(moved,1);session.dispose();assert.equal(finish.cancelled,true);
});
test('カードの答えは受理されるまで確定せず、言い直しを同じ本文で送る',async()=>{
  const card:ChatItem={kind:'insight',id:'i',label:'旅',sentence:'仮説',reaction:null};
  let accept!:()=>void,body:unknown;
  const gate=new Promise<void>((resolve)=>{accept=resolve;});
  const session=fixture((async(_path,options)=>{body=options!.body;await gate;options!.stream!.accepted();options!.stream!.event({t:'text',v:'教えてくれてありがとう。'});}) as CallApi,[card]);
  const sending=session.react('i','partly',' 一緒にいた人が大切だった。 ');
  assert.equal((session.getSnapshot().items[0] as typeof card).reaction,null);
  assert.deepEqual(body,{kind:'reaction',insightId:'i',reaction:'partly',words:'一緒にいた人が大切だった。',wordReview:1});
  accept();await sending;assert.equal((session.getSnapshot().items[0] as typeof card).reaction,'partly');assert.deepEqual(session.getSnapshot().items[1],{kind:'me',text:'ちょっと違う\n一緒にいた人が大切だった。'});session.dispose();
});
test('400で入力を拒否されたカードは答え済みにせず、反応を押し直せる',async()=>{
  const card:ChatItem={kind:'insight',id:'i',label:'旅',sentence:'仮説',reaction:null};let calls=0;
  const session=fixture((async()=>{calls++;throw new ApiError('うまく受け取れなかったよ',400);}) as CallApi,[card]);
  await session.react('i','no','');assert.equal((session.getSnapshot().items[0] as typeof card).reaction,null);await session.react('i','yes','');assert.equal(calls,2);session.dispose();
});
test('言い直し前のカードへの409は、再送せず最新の会話を読み直して確かめる', async () => {
  const old: ChatItem = { kind: 'insight', id: 'old', label: '最初の言葉', sentence: '先に歩く時間が好きなのかも。', reaction: null };
  const current: ChatItem = { kind: 'insight', id: 'current', label: '言い直した言葉', sentence: '迷ったとき、自分から確かめに行くのかも。', reaction: null };
  let posts = 0;
  const session = fixture((async (path, options) => {
    if (path.endsWith('/view')) return { state: 'owner', memory: { status: 'cooking' }, chat: [{ ...old, reaction: 'partly' }, current] };
    posts++;
    if (posts === 1) throw new ApiError('最新の会話を開いて、もう一度見てね。', 409, 'INSIGHT_CHANGED');
    assert.equal((options!.body as { insightId: string }).insightId, 'current');
    options!.stream!.accepted();
  }) as CallApi, [old]);
  await session.react('old', 'yes', '');
  assert.equal(session.getSnapshot().needsReload, true);
  assert.equal((session.getSnapshot().items[0] as typeof old).reaction, null);
  await session.react('old', 'yes', '');
  assert.equal(posts, 1, '古いカードを再送しない');
  await session.reload();
  assert.equal(session.getSnapshot().needsReload, false);
  assert.equal(session.getSnapshot().items.at(-1)?.kind, 'insight');
  await session.react('current', 'yes', '');
  assert.equal(posts, 2);
  assert.equal((session.getSnapshot().items.find(item => item.kind === 'insight' && item.id === 'current') as typeof current).reaction, 'yes');
  session.dispose();
});
test('応答前の切断は照合まで再送せず、保存済みなら書きかけを消す', async () => {
  let posts = 0, failRead = true;
  const words = '海でゆっくり話せた';
  const session = fixture((async (path) => {
    if (path.endsWith('/view')) {
      if (failRead) throw new ApiError('offline', 0);
      return { state:'owner', memory:{status:'cooking'}, chat:[...initial,{kind:'me',text:words},{kind:'memoreat',text:'聞いているよ。'}] };
    }
    posts++; throw new TypeError('reply lost after commit');
  }) as CallApi);
  session.setInput(words); await session.send();
  assert.equal(session.getSnapshot().busy, false);
  assert.equal(session.getSnapshot().needsReload, true);
  await session.send(); await session.reload(); await session.send();
  assert.equal(posts, 1); assert.equal(session.getSnapshot().needsReload, true);
  failRead = false; await session.reload();
  assert.equal(session.getSnapshot().needsReload, false);
  assert.equal(session.getSnapshot().input, '');
  await session.send(); assert.equal(posts, 1); session.dispose();
});
test('未記録なら読み直した後も入力を保ち、写真選択とカード反応も照合前には送らない', async () => {
  let posts = 0;
  const card:ChatItem = {kind:'insight',id:'i',label:'旅',sentence:'仮説',reaction:null};
  const session=fixture((async(path) => {
    if(path.endsWith('/view')) return {state:'owner',memory:{status:'cooking'},chat:[card]};
    posts++; throw new ApiError('server failure',500);
  }) as CallApi,[card]);
  await session.react('i','yes',''); await session.react('i','no','');
  assert.equal(posts,1); assert.equal(session.getSnapshot().needsReload,true);
  await session.reload(); await session.react('i','yes',''); assert.equal(posts,2); session.dispose();
  const photo=fixture((async(path) => {
    if(path.endsWith('/view')) return {state:'owner',memory:{status:'cooking'},chat:[{kind:'memoreat',text:'どれ？[[pick]]'}]};
    posts++; throw new TypeError('offline');
  }) as CallApi,[{kind:'memoreat',text:'どれ？[[pick]]'}]);
  photo.setInput('この時間'); await photo.pick(1); await photo.pick(2); assert.equal(posts,3);
  await photo.reload(); assert.equal(photo.getSnapshot().input,'この時間'); photo.dispose();
});
test('ストリームのerrorイベントも読み直すまで次の発言を送らない',async()=>{
  let posts=0;
  const session=fixture((async(_path, options)=>{posts++;options!.stream!.accepted();options!.stream!.event({t:'error',v:'少ししてから試してね'});options!.stream!.event({t:'done'});}) as CallApi);
  session.setInput('海へ');await session.send();session.setInput('もう一度');await session.send();
  assert.equal(posts,1);assert.equal(session.getSnapshot().needsReload,true);assert.equal(session.getSnapshot().busy,false);session.dispose();
});

test('そろそろ結ぶ：3回話したあと、「この旅のあなた」が出るまで1回だけ出す',async()=>{
  const { canWrap, WRAP_LABEL } = await import('../src/lib/chat');
  const me=(text:string)=>({kind:'me' as const,text});
  const remori={kind:'memoreat' as const,text:'どうだった？'};
  assert.equal(canWrap([remori,me('海'),remori,me('楽しい')]),false);
  assert.equal(canWrap([remori,me('海'),remori,me('楽しい'),remori,me('また行きたい')]),true);
  assert.equal(canWrap([me('海'),me('楽しい'),me(WRAP_LABEL)]),false);
  assert.equal(canWrap([me('海'),me('楽しい'),me('うん'),{kind:'insight',id:'x',label:'l',sentence:'s',reaction:null}]),false);
});

test('1問ずつのカード：いまの問いはREMORIのいちばん新しい発言から後ろ。前の話は畳む', async () => {
  const { splitTalk } = await import('../src/lib/chat');
  const q=(text:string)=>({kind:'memoreat' as const,text}), a=(text:string)=>({kind:'me' as const,text});
  assert.deepEqual(splitTalk([]),{history:[],current:[]});
  assert.deepEqual(splitTalk([a('はじめ')]),{history:[],current:[a('はじめ')]});
  const items=[q('1'),a('こたえ1'),q('2'),a('こたえ2')];
  assert.deepEqual(splitTalk(items),{history:[q('1'),a('こたえ1')],current:[q('2'),a('こたえ2')]});
});
