import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApi } from '../src/lib/api';
import { parseHome } from '../src/lib/home';
import { availableDate, insightPresentation, parseKizuki, validOwnQuestion, type TalkPhase } from '../src/lib/talk';
import { TalkSession } from '../src/lib/talk-session';

const invite = { kind: 'remori', text: 'ねえ、ちょっと変なたとえ話してもいい？' };
const offer = { kind: 'offer', question: '思い出と、これから。どっちを大事にしたい？', sides: ['思い出', 'これから'] };
const snapshot = (phase: TalkPhase = 'invite', items: unknown[] = [invite]) => ({ state: 'active', talkId: 'talk-1', phase, items });
const json = (value: unknown, status = 200) => Response.json(value, { status });
test('いまのきみは否定・訂正後に元の見方を再主張せず、本人の言い直しだけを残す',()=>{
  const original={metaphor:'色を集める人',meaning:'選ぶ時間が大切なのかも。'};
  for(const reaction of ['no','partly'] as const){
    const withoutWords=insightPresentation({...original,reaction,ownWords:'  '});
    assert.ok(!JSON.stringify(withoutWords).includes(original.metaphor));
    assert.ok(!JSON.stringify(withoutWords).includes(original.meaning));
    const revised=insightPresentation({...original,reaction,ownWords:'  並んだ形を覚えていたい。  '});
    assert.equal(revised.heading,'きみが言い直したこと');assert.equal(revised.body,'並んだ形を覚えていたい。');
    assert.ok(!JSON.stringify(revised).includes(original.meaning));
  }
  const pending=insightPresentation({...original,reaction:null});
  assert.equal(pending.heading,'まだ確かめていないこと');assert.equal(pending.metaphor,original.metaphor);assert.equal(pending.body,original.meaning);
  assert.equal(insightPresentation({...original,reaction:'yes'}).heading,original.metaphor);
});
test('履歴の旧データの否定を未回答に戻さず、配信された本人の言い直しを保持する',()=>{
  const base={id:'past',createdAt:'2026-11-01',metaphor:'元の仮説',trips:['ある日']};
  const parsed=parseKizuki({talk:{state:'none'},questions:[],changes:[],insights:[{...base,reaction:'no'},{...base,id:'partly',reaction:'partly',ownWords:'私の言葉'}, {...base,id:'pending',reaction:null}]})!;
  assert.equal(parsed.insights![0].reaction,'no');
  assert.ok(!JSON.stringify(insightPresentation(parsed.insights![0])).includes('元の仮説'));
  assert.equal(insightPresentation(parsed.insights![1]).body,'私の言葉');
  assert.equal(insightPresentation(parsed.insights![2]).heading,'まだ確かめていないこと');
});
const stream = (events: unknown[], done = true) => {
  const bytes = new TextEncoder().encode('\n' + events.map(event => JSON.stringify(event) + '\n\n').join('') + (done ? '{"t":"done"}\n' : ''));
  return new Response(new ReadableStream({ start(controller) {
    // 日本語のUTF-8の途中でも分割する。
    for (let i = 0; i < bytes.length; i += 5) controller.enqueue(bytes.slice(i, i + 5));
    controller.close();
  } }), { headers: { 'content-type': 'application/x-ndjson' } });
};
function setup(responses: (Response | (() => Promise<Response>))[]) {
  const requests: { body: Record<string, unknown> | null; headers: Headers; method: string }[] = [];
  let home = 0, blocked = 0, proof: string | undefined = 'open-proof';
  const api = createApi({ auth: {
    getSession: async () => ({ access_token: 'access-token', expires_at: 9999999999, user: { id: 'owner' } }),
    refreshSession: async () => null, unauthorized: async () => {},
  }, fetcher: async (_url, init) => {
    requests.push({ body: init?.body ? JSON.parse(String(init.body)) : null, headers: new Headers(init?.headers), method: init?.method ?? 'GET' });
    const result = responses.shift(); assert.ok(result, '予定外の通信');
    return typeof result === 'function' ? result() : result;
  } });
  const session = new TalkSession({ api, createClientId: randomUUID, readProof: () => proof, home: () => home++, blocked: () => blocked++ });
  return { session, requests, home: () => home, blocked: () => blocked, expire: () => { proof = undefined; } };
}

test('古いホーム・null・noneに入口を足さず、問いはサーバーの新しい順を維持して秘密の項目を捨てる', () => {
  assert.equal(parseHome({ bookCount: 0, books: [], reflection: null, remoriName: null }).kizuki, null);
  assert.equal(parseKizuki(null), null);
  assert.deepEqual(parseKizuki({ talk: { state: 'none', token: 'secret' }, questions: [{ question: '新しい', state: 'waiting', answer: 'secret' }, { question: '古い', state: 'answered' }], changes: ['変化'] }), { talk: { state: 'none' }, questions: [{ question: '新しい', state: 'waiting' }, { question: '古い', state: 'answered' }], changes: ['変化'] });
  assert.throws(() => parseKizuki({ talk: { state: 'waiting', availableAt: 'bad' }, questions: [], changes: [] }));
});
test('日付は端末のタイムゾーンによらず日本時間、書き換えは前後空白を除いたUnicode文字数', () => {
  assert.equal(availableDate('2026-10-22T15:00:00Z'), '10月23日');
  assert.equal(validOwnQuestion(' あいう '), false);
  assert.equal(validOwnQuestion(' 🌱🌱🌱🌱 '), true);
  assert.equal(validOwnQuestion('あ'.repeat(80)), true);
  assert.equal(validOwnQuestion('あ'.repeat(81)), false);
});
test('readyだけstart、すべての要求にBearerとREMORIのしるしを付ける', async () => {
  const f = setup([json({ state: 'ready' }), json(snapshot())]);
  await f.session.open();
  assert.equal(f.session.getSnapshot().phase, 'invite');
  assert.deepEqual(f.requests.map(r => r.body), [null, { kind: 'start' }]);
  for (const r of f.requests) { assert.equal(r.headers.get('authorization'), 'Bearer access-token'); assert.equal(r.headers.get('x-remori-open'), 'open-proof'); }
});
test('最初のGETの失敗は再確認で開始でき、startの応答が途切れた場合はactiveを再開する', async () => {
  const f = setup([json({error:'少ししてからもう一度'},503), json({state:'ready'}), json(snapshot())]);
  await f.session.open(); assert.equal(f.session.getSnapshot().needsReload,true); await f.session.reload();
  assert.equal(f.session.getSnapshot().phase,'invite');
  const pending = setup([json({state:'ready'}), () => Promise.reject(new TypeError('offline')), json(snapshot())]);
  await pending.session.open(); await pending.session.reload();
  assert.equal(pending.requests.filter(r=>r.body?.kind==='start').length,1);
  assert.equal(pending.session.getSnapshot().phase,'invite');
});
test('返事の文字はdone前から表示し、doneまで入力操作を戻さない', async () => {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({start(c){controller=c;}});
  const f=setup([json(snapshot('metaphor')),new Response(body,{headers:{'content-type':'application/x-ndjson'}})]);
  await f.session.open(); f.session.setInput('私の返事'); const pending=f.session.send();
  controller.enqueue(new TextEncoder().encode('{"t":"text","v":"少しずつ"}\n'));
  await new Promise(r=>setTimeout(r,0));
  assert.equal(f.session.getSnapshot().draft,'少しずつ'); assert.equal(f.session.getSnapshot().busy,true);
  f.session.setInput('重ねて送らない'); await f.session.send(); assert.equal(f.requests.length,2);
  controller.enqueue(new TextEncoder().encode('{"t":"done"}\n')); controller.close(); await pending;
  assert.equal(f.session.getSnapshot().busy,false); assert.equal(f.session.getSnapshot().draft,'');
});
test('activeを再開し、分割された日本語・空行・step・offer・doneを読む', async () => {
  const f = setup([json(snapshot('bridge', [invite, { kind: 'me', text: 'いいよ' }])), stream([{ t: 'text', v: '問いを' }, { t: 'text', v: '作ったよ。' }, { t: 'offer', question: offer.question, sides: offer.sides }, { t: 'step', phase: 'choice' }])]);
  await f.session.open(); f.session.setInput('思い出が大事'); await f.session.send();
  assert.match(String(f.requests[1].body?.clientId), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual(f.requests[1].body, { kind: 'message', text: '思い出が大事', talkId: 'talk-1', clientId: f.requests[1].body?.clientId });
  assert.equal(f.session.getSnapshot().busy, false);
  assert.equal(f.session.getSnapshot().phase, 'choice');
  assert.deepEqual(f.session.getSnapshot().items.slice(-2), [{ kind: 'remori', text: '問いを作ったよ。' }, offer]);
  await f.session.send(); assert.equal(f.requests.length, 2);
});
test('いいよの連打でもacceptを一度だけ送る', async () => {
  let resolve!: (r: Response) => void;
  const f = setup([json(snapshot()), () => new Promise(r => { resolve = r; })]);
  await f.session.open(); const pending = f.session.accept(); await f.session.accept();
  await new Promise(r => setTimeout(r, 0));
  resolve(stream([{ t: 'text', v: 'たとえ話ね。' }, { t: 'step', phase: 'metaphor' }])); await pending;
  assert.equal(f.requests.length, 2); assert.equal(f.session.getSnapshot().phase, 'metaphor');
  assert.equal(f.session.getSnapshot().items.filter(i => i.kind === 'me').length, 1);
});
test('また今度は返された言葉で終える', async () => {
  const f = setup([json(snapshot()), json({ phase: 'declined', text: 'わかった。また今度ね。' })]);
  await f.session.open(); await f.session.decline();
  assert.equal(f.session.getSnapshot().phase, 'declined');
  assert.deepEqual(f.session.getSnapshot().items.at(-1), { kind: 'remori', text: 'わかった。また今度ね。' });
});
for (const choice of ['keep', 'rewrite', 'skip'] as const) test(`問いの${choice}を送り、終了後にもう一度送れない`, async () => {
  const f = setup([json(snapshot('choice', [invite, offer])), json({ phase: 'done', text: '次の旅のとき、また聞くね。' })]);
  await f.session.open();
  if (choice === 'rewrite') { f.session.rewrite(); f.session.setOwnQuestion('abc'); await f.session.carry(choice); assert.equal(f.requests.length, 1); f.session.setOwnQuestion(' 次の旅では？ '); }
  await f.session.carry(choice); await f.session.carry(choice);
  assert.deepEqual(f.requests[1].body, { kind: 'carry', choice, ...(choice === 'rewrite' ? { text: '次の旅では？' } : {}), talkId: 'talk-1' });
  assert.equal(f.session.getSnapshot().phase, 'done'); assert.equal(f.requests.length, 2);
});
for (const response of [() => stream([{ t: 'closing', v: '今日は、ここまで。' }, { t: 'step', phase: 'done' }]), () => json({ phase: 'done', text: '今日は、ここまで。' })]) test('問いなし終了を逐次応答・通常JSONの両方で受け取る', async () => {
  const f = setup([json(snapshot('both')), response()]); await f.session.open(); f.session.setInput('どっちも'); await f.session.send();
  assert.equal(f.session.getSnapshot().phase, 'done'); assert.equal(f.session.getSnapshot().error, null);
});
for (const recorded of [true, false]) test(`通信切断は自動再送せずGETで照合する（保存${recorded ? '済み' : 'なし'}）`, async () => {
  const f = setup([json(snapshot('metaphor')), stream([{ t: 'text', v: '途中' }], false), json(snapshot('bridge', recorded ? [invite, { kind: 'me', text: '私の返事' }, { kind: 'remori', text: '保存済み' }] : [invite]))]);
  await f.session.open(); f.session.setInput('私の返事'); await f.session.send();
  assert.equal(f.session.getSnapshot().needsReload, true);
  await f.session.send(); assert.equal(f.requests.length, 2);
  await f.session.reload(); assert.equal(f.requests[2].method, 'GET');
  assert.equal(f.session.getSnapshot().input, recorded ? '' : '私の返事'); assert.equal(f.session.getSnapshot().needsReload, false);
});
test('errorとdoneが続いても失敗を消さず、読み直すまでボタンを止める', async () => {
  const f = setup([json(snapshot()), stream([{ t: 'error', v: 'ごめんね、うまく考えられなかった。' }])]);
  await f.session.open(); await f.session.accept(); await f.session.accept();
  assert.equal(f.session.getSnapshot().busy, false); assert.equal(f.session.getSnapshot().needsReload, true); assert.equal(f.requests.length, 2);
});
test('NOT_OPENEDは内容を消してロック、NOT_YETだけホームへ、ほかの409は再確認', async () => {
  for (const [status, code] of [[403, 'NOT_OPENED'], [409, 'NOT_YET'], [409, 'BUSY']] as const) {
    const f = setup([json(snapshot()), json({ error: 'サーバーの言葉', errorCode: code }, status)]);
    await f.session.open(); await f.session.accept();
    assert.equal(f.blocked(), code === 'NOT_OPENED' ? 1 : 0); assert.equal(f.home(), code === 'NOT_YET' ? 1 : 0);
    if (code === 'NOT_OPENED') assert.deepEqual(f.session.getSnapshot().items, []);
    if (code === 'BUSY') assert.equal(f.session.getSnapshot().error, 'サーバーの言葉');
  }
});
test('しるしが失効したら送信しない、画面を閉じた後の応答を表示しない', async () => {
  const expired = setup([json(snapshot())]); await expired.session.open(); expired.expire(); await expired.session.accept(); assert.equal(expired.requests.length, 1); assert.equal(expired.blocked(), 1);
  let resolve!: (r: Response) => void;
  const f = setup([() => new Promise(r => { resolve = r; })]); const loading = f.session.open();
  await new Promise(r => setTimeout(r, 0)); f.session.dispose(); resolve(json(snapshot())); await loading;
  assert.deepEqual(f.session.getSnapshot().items, []);
});

for (const phase of ['bridge', 'choice', 'done'] as const) test(`保存前のGETを挟んだ再送は同じUUIDで、duplicateの${phase}を会話全体に反映する`, async () => {
  const items = [invite, { kind: 'me', text: '私の返事' }, { kind: 'remori', text: '保存した返事' }, ...(phase === 'choice' ? [offer] : [])];
  const f = setup([json(snapshot('metaphor')), stream([{ t: 'text', v: '途中の返事' }], false),
    json(snapshot('metaphor')), json(snapshot('metaphor')), json({ duplicate: true, phase, items })]);
  await f.session.open(); f.session.setInput(' 私の返事 '); await f.session.send();
  await f.session.reload(); await f.session.reload(); await f.session.send();
  const messages = f.requests.filter(r => r.body?.kind === 'message');
  assert.equal(messages.length, 2);
  assert.equal(messages[1].body?.clientId, messages[0].body?.clientId);
  const state = f.session.getSnapshot();
  assert.deepEqual(state.items, items);
  assert.equal(state.phase, phase); assert.equal(state.input, ''); assert.equal(state.draft, '');
  assert.equal(state.needsReload, false); assert.equal(state.error, null); assert.equal(state.busy, false);
});

test('再送も切断したらIDを保持し、成功後は同じ文章の別の発言にも新しいUUIDを付ける', async () => {
  const f = setup([json(snapshot('metaphor')), () => Promise.reject(new TypeError('offline')),
    json(snapshot('metaphor')), json({ error: 'まだ考えているよ' }, 409), json(snapshot('metaphor')),
    stream([{ t: 'text', v: '返事' }]), stream([{ t: 'text', v: '次の返事' }])]);
  await f.session.open(); f.session.setInput('同じ言葉'); await f.session.send();
  await f.session.reload(); await f.session.send();
  await f.session.reload(); await f.session.send();
  f.session.setInput('同じ言葉'); await f.session.send();
  const ids = f.requests.filter(r => r.body?.kind === 'message').map(r => r.body?.clientId);
  assert.equal(ids.length, 4); assert.equal(ids[0], ids[1]); assert.equal(ids[1], ids[2]); assert.notEqual(ids[2], ids[3]);
});

test('未保存の発言を書き換えて送るときは別のUUIDを使う', async () => {
  const f = setup([json(snapshot('metaphor')), stream([], false), json(snapshot('metaphor')), stream([{ t: 'text', v: '返事' }])]);
  await f.session.open(); f.session.setInput('元の発言'); await f.session.send(); await f.session.reload();
  f.session.setInput('書き換えた発言'); await f.session.send();
  assert.notEqual(f.requests[1].body?.clientId, f.requests[3].body?.clientId);
  assert.equal(f.requests[3].body?.text, '書き換えた発言');
});

test('duplicateでも会話が壊れていたら成功扱いせず、読み直しに同じ送信IDを残す', async () => {
  const f = setup([json(snapshot('metaphor')), json({ duplicate: true, phase: 'bridge', items: [{}] }),
    json(snapshot('metaphor')), json({ duplicate: true, phase: 'bridge', items: [invite, { kind: 'me', text: '私の返事' }] })]);
  await f.session.open(); f.session.setInput('私の返事'); await f.session.send();
  assert.equal(f.session.getSnapshot().needsReload, true);
  await f.session.reload(); await f.session.send();
  assert.equal(f.requests[1].body?.clientId, f.requests[3].body?.clientId);
  assert.equal(f.session.getSnapshot().error, null);
});
