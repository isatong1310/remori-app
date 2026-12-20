import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SourceTextModule, SyntheticModule } from 'node:vm';
import * as crypto from 'node:crypto';
import ts from 'typescript';
import { z } from 'zod';
import * as shelfBooks from './shelf-books.ts';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'only-local-unit-tests-not-a-service-key';
async function load(path, mocks) {
  mocks = { './shelf-books': shelfBooks, ...mocks };
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const mod = new SourceTextModule(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  await mod.link(name => {
    assert(name in mocks, `想定外の依存: ${name}`);
    const values = mocks[name];
    return new SyntheticModule(Object.keys(values), function() { for (const [key,value] of Object.entries(values)) this.setExport(key,value); });
  });
  await mod.evaluate(); return mod.namespace;
}
const proof = await load('./auth-proof.ts', { 'server-only': {}, 'node:crypto': crypto });
class LoginError extends Error { constructor(message,status=400){ super(message);this.status=status; } }
const uid='10000000-0000-4000-8000-000000000001', sid='20000000-0000-4000-8000-000000000001';
const email='owner@example.test', password='Long-Cedar-Thread-8';
const session = (token='otp') => ({access_token:token,refresh_token:'refresh',user:{id:uid,email}});
function request(body, bearer='mobile') { return new Request('https://remori.jp/api/auth/test',{method:'POST',headers:{'content-type':'application/json',...(bearer?{authorization:`Bearer ${bearer}`}:{})},body:JSON.stringify(body)}); }
async function flow(overrides={}) {
  const calls=[], consumed=new Set(), cookies=new Map();
  const state={ready:true,active:true,version:'v1',email,hasAssets:true,...overrides.state};
  let identity={id:uid,sid,email,bearer:true,amr:[{method:'oauth',timestamp:Math.floor(Date.now()/1000)}],...overrides.identity};
  const auth={
    getClaims: async token => ({data:{claims:{sub: token==='other'? 'other':uid,session_id:token==='password'?'password-session':sid}}}),
    signInWithPassword: async args => {calls.push(['password',args]);return args.password===password?{data:{session:session('password'),user:{id:overrides.passwordUid??uid}},error:null}:{data:{session:null},error:{status:400}};},
    signInWithOtp: async args => {calls.push(['send',args]);return {error:null};},
    verifyOtp: async args => {calls.push(['code',args]);return args.token==='123456'?{data:{session:session(overrides.otpToken??'otp')},error:null}:{data:{},error:{status:403}};},
    signOut: async () => {calls.push(['signout']);return{};},
    setSession: async value => {calls.push(['cookieSession',value]);return{error:null};},
  };
  const mockState={LoginError,authReady:async()=>{if(overrides.notReady)throw new LoginError('not ready',503);},authState:async()=>state,
    authLimit:async()=>{if(overrides.limited)throw new LoginError('wait',429);},
    consumeProof:async nonce=>{if(consumed.has(nonce))throw new LoginError('used',403);consumed.add(nonce);},
    ownsTag:async(user,tag)=>{calls.push(['tag',user,tag]);return user===uid&&tag?.id==='owned-tag';},
  };
  const mod=await load('./two-step.ts',{
    'server-only':{},'node:crypto':crypto,'@supabase/supabase-js':{createClient:()=>({auth})},'next/headers':{cookies:async()=>({set:(k,v)=>cookies.set(k,v),delete:k=>cookies.delete(k)})},zod:{z},
    './auth':{authClient:async()=>({auth}),AUTH_COOKIE_OPTIONS:{httpOnly:true},baseIdentity:async()=>identity,currentUser:async()=>null},
    './clients':{supabase:{auth:{admin:{updateUserById:async(user,args)=>{calls.push(['update',user,args]);state.version=args.app_metadata.remori_password_version;return{error:null};}}}}},
    './auth-state':mockState,'./auth-proof':proof,
  });
  return {mod,calls,state,cookies,identity,run:(name,body,bearer)=>mod.loginRoute(()=>mod[name](request(body,bearer)))};
}

test('完了証明は改ざん・期限・別セッション・別人・変更前の版を拒否する',()=>{
  const value=proof.issueProof({purpose:'complete',uid,sid,version:'v1'},60,1000000);
  const good=proof.readProof(value,'complete',1000001);
  assert(proof.matchesProof(good,{id:uid,sid,version:'v1'}));
  for(const identity of [{id:'other',sid,version:'v1'},{id:uid,sid:'other',version:'v1'},{id:uid,sid,version:'v2'}])assert(!proof.matchesProof(good,identity));
  assert.equal(proof.readProof(value+'x','complete',1000001),null);
  assert.equal(proof.readProof(value,'email',1000001),null);
  assert.equal(proof.readProof(value,'complete',1060000),null);
  assert(!proof.indexPageId(uid,'tag-secret').includes('tag-secret'));
  assert.notEqual(proof.indexPageId(uid,'tag-secret'),proof.indexPageId('other','tag-secret'));
});
test('短い・よくある・数字だけのパスワードを断り、長い語句を許可',()=>{
  for(const value of ['short','password123','12345678','aaaaaaaa','Qwerty123!','remori123','1234567890!',' password ','😀😀😀😀'])assert(proof.passwordIssue(value,email));
  assert.equal(proof.passwordIssue(password,email),null);
});
test('パスワードが違えばメールを送らず、正しいときだけ秘密を含まない確認を発行',async()=>{
  const f=await flow();
  assert.equal((await f.run('startEmail',{email,password:'wrong',mode:'login'})).status,403);
  assert(!f.calls.some(x=>x[0]==='send'));
  const response=await f.run('startEmail',{email,password,mode:'login'}),body=await response.json();
  assert.equal(response.status,200);assert(proof.readProof(body.challenge,'email'));assert(!JSON.stringify(body).includes(password));
  assert.equal(f.calls.filter(x=>x[0]==='send').length,1);
});
test('OTPだけ・別メールのパスワード確認では通常ログインを完成させない',async()=>{
  const f=await flow();
  assert.equal((await f.run('verifyEmail',{email,code:'123456',mode:'login'})).status,403);
  const challenge=proof.issueProof({purpose:'email',uid,sid,version:'v1',email:'other@example.test'},600);
  assert.equal((await f.run('verifyEmail',{email,code:'123456',mode:'login',challenge})).status,403);
  assert(!f.calls.some(x=>x[0]==='code'));
  const pending=await(await f.run('verifyEmail',{email,code:'123456',mode:'recover'})).json();
  assert.equal(pending.stage,'password');assert.equal(pending.proof,null);
});
test('パスワード＋OTPは同じ人・同じ版で1回だけ完成。WebはHttpOnly cookieへ',async()=>{
  const f=await flow(),challenge=proof.issueProof({purpose:'email',uid,sid,version:'v1',email},600);
  const body={email,code:'123456',mode:'login',challenge};
  const response=await f.run('verifyEmail',body),result=await response.json();
  assert.equal(result.stage,'complete');assert(proof.matchesProof(proof.readProof(result.proof,'complete'),{id:uid,sid,version:'v1'}));
  assert.equal((await f.run('verifyEmail',body)).status,403);
  const other=await flow({otpToken:'other'});assert.equal((await other.run('verifyEmail',body)).status,403);
  const changed=await flow({state:{version:'v2'}});assert.equal((await changed.run('verifyEmail',body)).status,403);
  const web=await flow(),webResponse=await web.run('verifyEmail',body,null),webBody=await webResponse.json();
  assert(!('session'in webBody));assert(!('proof'in webBody));assert(web.cookies.has(proof.TWO_STEP_COOKIE));
});
test('SNS後も正しいREMORIパスワードが必要。パスワードだけのJWTと古いSNSを拒否',async()=>{
  const f=await flow();assert.equal((await f.run('finishPassword',{mode:'login',password:'wrongpass'})).status,403);
  assert.equal((await(await f.run('finishPassword',{mode:'login',password})).json()).stage,'complete');
  for(const amr of [[{method:'password',timestamp:Date.now()/1000}],[{method:'oauth',timestamp:Date.now()/1000-601}],['oauth']]){
    const denied=await flow({identity:{amr}});assert.equal((await denied.run('finishPassword',{mode:'login',password})).status,401);
    assert.equal((await(await denied.mod.loginStatus()).json()).stage,'signedOut');
  }
  const other=await flow({passwordUid:'other'});assert.equal((await other.run('finishPassword',{mode:'login',password})).status,403);
});
test('初回の既存所有者と復旧は自分のタグが必須。回数・準備不足も閉じる',async()=>{
  const f=await flow();
  assert.equal((await f.run('finishPassword',{mode:'setup',password})).status,403);
  for(const tag of [undefined,{kind:'page',id:'other-tag'},{kind:'remori',id:'unowned'}])assert.equal((await f.run('finishPassword',{mode:'recover',password,tag})).status,403);
  assert(!f.calls.some(x=>x[0]==='update'));
  const recovered=await(await f.run('finishPassword',{mode:'recover',password,tag:{kind:'page',id:'owned-tag'}})).json();
  assert.equal(recovered.stage,'complete');const update=f.calls.find(x=>x[0]==='update');assert.equal(update[2].app_metadata.remori_previous_password_version,'v1');
  assert.equal((await f.run('finishPassword',{mode:'recover',password,tag:{kind:'page',id:'owned-tag'}})).status,403);
  const legacy=await flow({state:{version:null}});assert.equal((await legacy.run('finishPassword',{mode:'setup',password})).status,403);
  const fresh=await flow({state:{version:null,hasAssets:false}});assert.equal((await(await fresh.run('finishPassword',{mode:'setup',password})).json()).stage,'complete');
  assert.equal((await(await flow({notReady:true})).run('startEmail',{email,password,mode:'login'})).status,503);
  assert.equal((await(await flow({limited:true})).run('startEmail',{email,password,mode:'login'})).status,429);
});

test('通常APIの認証は完了証明と現在のAuth状態を要求し、Bearer失敗時cookieへ戻らない',async()=>{
  let authorization='Bearer first', headerProof=null, version='v1', active=true, reads=0;
  const token=proof.issueProof({purpose:'complete',uid,sid,version},600);
  const auth={getClaims:async t=>({data:t==='invalid'?null:{claims:{sub:uid,session_id:sid,email}}})};
  const mod=await load('./auth.ts',{
    'server-only':{},'@supabase/ssr':{createServerClient:()=>({auth})},'@supabase/supabase-js':{createClient:()=>({auth})},
    'next/headers':{headers:async()=>({get:k=>k==='authorization'?authorization:k===proof.TWO_STEP_HEADER?headerProof:null}),cookies:async()=>({get:()=>({value:token}),getAll:()=>[]})},
    './auth-proof':proof,'./auth-state':{authState:async()=>{reads++;return{active,version,email};}},
  });
  assert.equal(await mod.currentUser(),null);assert.equal(reads,0);
  headerProof=token;assert.deepEqual(await mod.currentUser(),{id:uid,email});
  authorization='Bearer invalid';assert.equal(await mod.currentUser(),null);
  authorization='broken';assert.equal(await mod.currentUser(),null);
  authorization=null;assert.deepEqual(await mod.currentUser(),{id:uid,email});
  version='v2';assert.equal(await mod.currentUser(),null);version='v1';active=false;assert.equal(await mod.currentUser(),null);
});

test('目次にタグIDを出さず、つなぎ直しは本人の目次IDだけをサーバー内で逆引き',async()=>{
  const books=[{id:'book',volume:1,pages:[{id:'physical-tag-secret',position:1,title:'旅',photoPath:null}]}];
  const home=await load('./home.ts',{'server-only':{},'./owners':{listOwnerBooks:async owner=>owner===uid?books:[]},'./memories':{signedViewUrls:async()=>new Map()},'./auth-proof':proof});
  const result=await home.homeBooks(uid),index=result[0].pages[0].id;
  assert(!JSON.stringify(result).includes('physical-tag-secret'));
  assert.equal(await home.resolveIndexPageId(uid,index),'physical-tag-secret');
  assert.equal(await home.resolveIndexPageId('other',index),null);
  assert.equal(await home.resolveIndexPageId(uid,'physical-tag-secret'),null);
  const calls=[];
  const route=await load('../../app/api/relink/route.ts',{
    zod:{z},'@/lib/server/api':{jsonError:(status,error)=>Response.json({error},{status}),parseBody:async(r,s)=>s.safeParse(await r.json())},
    '@/lib/server/auth':{currentUser:async()=>({id:uid})},'@/lib/server/remori':{openedFromRemori:async()=>true},'@/lib/server/home':home,
    '@/lib/server/relink':{relinkTrip:async(...args)=>{calls.push(args);return{state:'relinked',title:'旅',position:2};}},
  });
  const response=await route.POST(request({fromPageId:index,toPageId:'new-physical-tag'}));assert.equal(response.status,200);assert.deepEqual(calls,[[uid,'physical-tag-secret','new-physical-tag']]);
  assert(!JSON.stringify(await response.json()).includes('physical-tag'));
  assert.equal((await route.POST(request({fromPageId:'physical-tag-secret',toPageId:'new-physical-tag'}))).status,400);
});
test('2段階未完了ならページ・REMORIの存在もDBに問い合わせない',async()=>{
  const blocked={from(){throw new Error('認証前のDB読み取り');}};
  const owners=await load('./owners.ts',{'server-only':{},'node:crypto':crypto,'./clients':{supabase:blocked},'./auth':{currentUser:async()=>null}});
  assert.deepEqual(await owners.pageAccess('unknown-tag'),{state:'signedOut'});
  const remori=await load('./remori.ts',{'server-only':{},'node:crypto':crypto,'next/headers':{cookies:async()=>({}),headers:async()=>({})},'./clients':{supabase:blocked},'./auth':{currentUser:async()=>null},'./owners':{ensureOwner:async()=>{}}});
  assert.deepEqual(await remori.remoriAccess('unknown-tag'),{state:'signedOut'});
});
