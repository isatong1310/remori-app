import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, createApi, type ApiAuth, type ApiSession } from '../src/lib/api';

const now = 1_800_000_000_000;
const fresh = (): ApiSession => ({ access_token: 'test-access-token', expires_at: now / 1000 + 3600, user: { id: 'owner-a' } });
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
test('401もサーバーのerrorとerrorCodeをログアウト先へ渡す', async () => {
  let seen: ApiError | undefined;
  const api=createApi({auth:{getSession:async()=>fresh(),refreshSession:async()=>null,unauthorized:async error=>{seen=error;}},now:()=>now,fetcher:async()=>json({error:'ログインし直してね。',errorCode:'SIGNED_OUT'},401)});
  await assert.rejects(api('/api/relink',{method:'POST',body:{}}),{message:'ログインし直してね。',code:'SIGNED_OUT'});
  assert.equal(seen?.message,'ログインし直してね。');
});
function fixture(fetcher: typeof fetch, initial: ApiSession | null = fresh()) {
  let session = initial;
  let refreshed = 0;
  let loggedOut = 0;
  const auth: ApiAuth = {
    getSession: async () => session,
    refreshSession: async () => { refreshed++; session = fresh(); return session; },
    unauthorized: async () => { session = null; loggedOut++; },
  };
  return { auth, api: createApi({ auth, fetcher, now: () => now }), stats: () => ({ refreshed, loggedOut }), setSession: (s: ApiSession | null) => { session = s; } };
}
test('同じAPIにBearer・本文・メモリのしるしを付ける。Cookieは使わない', async () => {
  const f = fixture(async (url, init) => {
    assert.equal(url, 'https://remori.jp/api/p/abc/link');
    assert.equal(init?.method, 'POST');
    assert.equal(init?.body, '{"code":null}');
    assert.equal(init?.credentials, 'omit');
    assert.equal(init?.redirect, 'error');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer test-access-token');
    assert.equal(new Headers(init?.headers).get('x-remori-open'), 'test-proof');
    return json({ ok: true });
  });
  assert.deepEqual(await f.api('/api/p/abc/link', { method: 'POST', body: { code: null }, proof: 'test-proof' }), { ok: true });
});
test('期限が近いと更新し、同時の更新をひとつにまとめる', async () => {
  const f = fixture(async (_url, init) => {
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer test-access-token'); return json({ ok: true });
  }, { ...fresh(), access_token: 'old', expires_at: now / 1000 + 30 });
  let release!: (s: ApiSession) => void;
  let times = 0;
  f.auth.refreshSession = () => { times++; return new Promise((resolve) => { release = resolve; }); };
  const calls = [f.api('/api/home'), f.api('/api/home')];
  await new Promise((resolve) => setImmediate(resolve));
  release(fresh());
  await Promise.all(calls);
  assert.equal(times, 1);
});
test('401（HTMLの応答でも）はログインへ戻し、登録POSTを再送しない', async () => {
  let calls = 0;
  const f = fixture(async () => { calls++; return new Response('<html>401</html>', { status: 401 }); });
  await assert.rejects(f.api('/api/p/abc/link', { method: 'POST', body: { code: null } }), (error: unknown) => error instanceof ApiError && error.status === 401);
  assert.deepEqual(f.stats(), { refreshed: 0, loggedOut: 1 });
  assert.equal(calls, 1);
  assert.equal(await f.auth.getSession(), null);
});
test('失効したrefresh tokenでは送信せずログインへ戻す', async () => {
  const f = fixture(async () => { assert.fail('送信しない'); }, { ...fresh(), expires_at: 1 });
  f.auth.refreshSession = async () => null;
  await assert.rejects(f.api('/api/home'), ApiError);
  assert.equal(f.stats().loggedOut, 1);
});
test('通信切断や更新中の一時的な失敗ではセッションを消さない', async () => {
  const f = fixture(async () => { throw new TypeError('offline'); });
  await assert.rejects(f.api('/api/home'), (error: unknown) => error instanceof ApiError && error.status === 0);
  assert.equal(f.stats().loggedOut, 0);
  f.setSession({ ...fresh(), expires_at: 1 });
  f.auth.refreshSession = async () => { throw new ApiError('offline', 0); };
  await assert.rejects(f.api('/api/home'), ApiError);
  assert.equal(f.stats().loggedOut, 0);
});
test('別の人への切替中に届いた以前の応答や401を渡さない', async () => {
  const f = fixture(async () => { f.setSession({ ...fresh(), user: { id: 'owner-b' } }); return json({}, 401); });
  await assert.rejects(f.api('/api/home'), ApiError);
  assert.equal(f.stats().loggedOut, 0);
  assert.equal((await f.auth.getSession())?.user.id, 'owner-b');
});
test('外部URL・相対パス・不正baseへトークンを送らない', async () => {
  const f = fixture(async () => { assert.fail('送信しない'); });
  for (const path of ['https://evil.test/api/home', '//evil.test/api/home', '/api/../home', '/api/home?x=1']) await assert.rejects(f.api(path));
  for (const base of ['http://remori.jp', 'https://user:pass@remori.jp', 'https://remori.jp/other']) assert.throws(() => createApi({ auth: f.auth, base }));
});
test('404のHTMLと不正JSONを安全なエラーにする', async () => {
  const f = fixture(async () => new Response('<html>missing</html>', { status: 404 }));
  await assert.rejects(f.api('/api/home'), (error: unknown) => error instanceof ApiError && error.status === 404);
});
test('取り消した操作を送らない', async () => {
  const f = fixture(async () => { assert.fail('送信しない'); });
  const abort = new AbortController(); abort.abort();
  await assert.rejects(f.api('/api/home', { signal: abort.signal }), { name: 'AbortError' });
});
test('地名は同じoriginのクエリにエンコードし、URLやパスとして解釈しない', async () => {
  const q = '鎌倉 &q=別の場所#https://evil.test';
  const f = fixture(async (url) => { const parsed = new URL(String(url)); assert.equal(parsed.origin, 'https://remori.jp'); assert.equal(parsed.pathname, '/api/geocode'); assert.equal(parsed.searchParams.get('q'), q); assert.equal([...parsed.searchParams].length, 1); return json({ results:[] }); });
  await f.api('/api/geocode', { query:{q} });
});
test('ストリームもBearerで送り、受理→少しずつ本文→doneを同じ認証で読む', async () => {
  const events:unknown[]=[];let accepted=false;
  const f=fixture(async (url,init)=>{assert.equal(url,'https://remori.jp/api/p/abc/chat');assert.equal(new Headers(init?.headers).get('authorization'),'Bearer test-access-token');assert.equal(new Headers(init?.headers).get('accept'),'application/x-ndjson');return new Response('{"t":"text","v":"海"}\n{"t":"done"}',{headers:{'Content-Type':'application/x-ndjson'}});});
  await f.api('/api/p/abc/chat',{method:'POST',body:{kind:'start'},stream:{accepted:()=>{accepted=true;},event:(event)=>{assert.equal(accepted,true);events.push(event);}}});assert.deepEqual(events,[{t:'text',v:'海'},{t:'done'}]);
});
test('ストリームの401ではログインへ戻し、送信を再試行しない', async () => {
  let sent=0;const f=fixture(async()=>{sent++;return json({error:'先にログインしてね'},401);});
  await assert.rejects(f.api('/api/p/abc/chat',{method:'POST',body:{kind:'message',text:'海'},stream:{accepted:()=>assert.fail('受理しない'),event:()=>assert.fail('表示しない')}}));assert.equal(sent,1);assert.equal(f.stats().loggedOut,1);
});
test('JSON本文を待つ間にアカウントが変わったら、古い本文を返さない', async () => {
  let release!: () => void;
  const body = new Promise<void>(resolve => { release = resolve; });
  const f = fixture(async () => ({ ok:true, status:200, json:async()=>{await body;return {private:'owner-a'};} }) as Response);
  const reading = f.api('/api/home');
  await new Promise(resolve => setImmediate(resolve));
  f.setSession({...fresh(),user:{id:'owner-b'}});release();
  await assert.rejects(reading, {status:401});
  assert.equal(f.stats().loggedOut,0);
});
test('JSON本文を待つ間の取消では成功結果を返さない', async () => {
  const controller = new AbortController();
  const f = fixture(async () => ({ok:true,status:200,json:async()=>{controller.abort();return {ok:true};}}) as Response);
  await assert.rejects(f.api('/api/p/page/bind',{method:'POST',body:{},signal:controller.signal}),{name:'AbortError'});
});
