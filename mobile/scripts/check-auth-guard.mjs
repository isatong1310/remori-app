// 本番への接続なし。専用のPostgreSQL / Supabase Authコンテナで、直接APIの迂回を確かめる。
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { createHmac, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
const name=`remori-auth-check-${process.pid}`, pg=`${name}-pg`, auth=`${name}-auth`;
const checks=[];
const docker=(args,input)=>execFileSync('docker',args,{input,encoding:'utf8',timeout:120000,stdio:['pipe','pipe','pipe']}).trim();
const sql=query=>docker(['exec','-i',pg,'psql','-U','postgres','-v','ON_ERROR_STOP=1','-tA'],query);
const pause=()=>new Promise(resolve=>setTimeout(resolve,250));
async function until(action){const end=Date.now()+60000;while(Date.now()<end){try{if(await action())return;}catch{}await pause();}throw new Error('起動の時間切れ');}
const secret=randomBytes(32).toString('hex'), header=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url');
const payload=Buffer.from(JSON.stringify({role:'service_role',iss:'supabase',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');
const admin=`${header}.${payload}.${createHmac('sha256',secret).update(`${header}.${payload}`).digest('base64url')}`;
try{
  docker(['network','create',name]);
  docker(['run','-d','--name',pg,'--network',name,'-e','POSTGRES_HOST_AUTH_METHOD=trust','postgres:17-alpine']);
  await until(()=>{docker(['exec',pg,'pg_isready','-h','127.0.0.1','-U','postgres']);return true;});
  sql('create schema auth; alter role postgres set search_path to auth, public; create role anon; create role authenticated; create role service_role; create table public.books(owner_id uuid); create table public.remoris(owner_id uuid);');
  docker(['run','-d','--name',auth,'--network',name,'-p','127.0.0.1::9999',
    '-e','GOTRUE_API_HOST=0.0.0.0','-e','GOTRUE_API_PORT=9999','-e','API_EXTERNAL_URL=http://localhost:9999','-e','GOTRUE_SITE_URL=http://localhost:8199',
    '-e','GOTRUE_DB_DRIVER=postgres','-e',`GOTRUE_DB_DATABASE_URL=postgres://postgres@${pg}:5432/postgres?sslmode=disable`,'-e','GOTRUE_DB_NAMESPACE=auth',
    '-e','GOTRUE_JWT_AUD=authenticated','-e','GOTRUE_JWT_ADMIN_ROLES=service_role','-e','GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated','-e',`GOTRUE_JWT_SECRET=${secret}`,
    '-e','GOTRUE_EXTERNAL_EMAIL_ENABLED=true','-e','GOTRUE_MAILER_AUTOCONFIRM=true','supabase/gotrue:v2.197.0']);
  const port=docker(['port',auth,'9999/tcp']).split(':').at(-1),base=`http://127.0.0.1:${port}`;
  await until(async()=> (await fetch(`${base}/health`)).ok);
  const call=async(path,body,token=admin,method='POST')=>{const r=await fetch(base+path,{method,headers:{Authorization:`Bearer ${token}`,'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return{status:r.status,body:await r.json()};};
  const user=await call('/admin/users',{email:'owner@example.test',email_confirm:true});assert.equal(user.status,200,JSON.stringify(user.body));const id=user.body.id;
  const guard=(await readFile(new URL('../review/1026_03/database.md',import.meta.url),'utf8')).split('```sql\n')[1].split('```')[0];sql(guard);
  sql(`insert into public.books values ('${id}');`);
  const otp=async(type='magiclink')=>{const link=await call('/admin/generate_link',{type,email:'owner@example.test'});assert.equal(link.status,200);const verified=await call('/verify',{email:'owner@example.test',token:link.body.email_otp,type:type==='magiclink'?'email':'recovery'});assert.equal(verified.status,200);return verified.body;};
  const first=await otp();
  const attack=await call('/user',{password:'Attacker-Password-9'},first.access_token,'PUT');assert(attack.status>=400);checks.push('メールOTPセッションでAuthの/userを直接呼んでも初回パスワードを設定できない');
  const setup=await call(`/admin/users/${id}`,{password:'Cedar-Thread-Owner-9',app_metadata:{remori_password_version:'v1',remori_previous_password_version:'none'}},admin,'PUT');assert.equal(setup.status,200,JSON.stringify(setup.body));checks.push('Admin APIのpassword→app_metadata更新は同一トランザクションで通る');
  const login=await call('/token?grant_type=password',{email:'owner@example.test',password:'Cedar-Thread-Owner-9'});assert.equal(login.status,200);
  const passwordClaims=JSON.parse(Buffer.from(login.body.access_token.split('.')[1],'base64url').toString());assert(passwordClaims.amr.some(x=>x.method==='password'));
  const second=await otp();const claims=JSON.parse(Buffer.from(second.access_token.split('.')[1],'base64url').toString());assert(claims.amr.some(x=>x.method==='otp'));
  assert((await call('/user',{password:'Attacker-Password-9'},second.access_token,'PUT')).status>=400);checks.push('設定済みでもメールOTPから直接パスワードを変更できない');
  assert((await call('/user',{password:'Attacker-Password-9',app_metadata:{remori_password_version:'forged',remori_previous_password_version:'v1'}},second.access_token,'PUT')).status>=400);checks.push('利用者がapp_metadataの承認版を偽造してもAuthが拒否');
  const recovery=await otp('recovery');assert((await call('/user',{password:'Attacker-Password-9'},recovery.access_token,'PUT')).status>=400);checks.push('Supabase標準のメール復旧セッションでも直接変更できない');
  const stale=await call(`/admin/users/${id}`,{password:'Stale-Password-9',app_metadata:{remori_password_version:'stale',remori_previous_password_version:'none'}},admin,'PUT');assert(stale.status>=400);checks.push('別の設定が終わった後の古い初回設定はロールバック');
  const reset=await call(`/admin/users/${id}`,{password:'New-Cedar-Thread-9',app_metadata:{remori_password_version:'v2',remori_previous_password_version:'v1'}},admin,'PUT');assert.equal(reset.status,200);
  assert((await call('/token?grant_type=password',{email:'owner@example.test',password:'Cedar-Thread-Owner-9'})).status>=400);
  assert.equal((await call('/token?grant_type=password',{email:'owner@example.test',password:'New-Cedar-Thread-9'})).status,200);checks.push('承認された復旧だけが成功し、古いパスワードは使えない');
  const state=JSON.parse(sql(`select public.remori_auth_state('${id}','${passwordClaims.session_id}');`));assert.equal(state.version,'v2');assert.equal(state.active,false);checks.push('復旧前のセッションが無効になり、版もv2になる');
  assert.throws(()=>sql(`begin; update auth.users set email='changed@example.test' where id='${id}'; commit;`));checks.push('承認のないメール変更もDBで拒否');
  const nonce='30000000-0000-4000-8000-000000000001';assert.equal(sql(`select public.remori_auth_consume('${nonce}',now()+interval '5 minutes');`),'t');assert.equal(sql(`select public.remori_auth_consume('${nonce}',now()+interval '5 minutes');`),'f');assert.equal(sql(`select public.remori_auth_consume('30000000-0000-4000-8000-000000000002',now()-interval '1 minute');`),'f');assert.throws(()=>sql('set role authenticated; select public.remori_auth_ready();'));checks.push('期限切れ・再利用・authenticatedからの管理RPC呼び出しを拒否');
  const limits=await Promise.all(Array.from({length:12},()=>new Promise((resolve,reject)=>{import('node:child_process').then(({execFile})=>execFile('docker',['exec',pg,'psql','-U','postgres','-tAc',"select public.remori_auth_limit(repeat('a',64),5,900)"],(e,out)=>e?reject(e):resolve(out.trim())));})));assert.equal(limits.filter(x=>x==='t').length,5);checks.push('12並列の試行でも5件だけ通し、残りを拒否');
  await writeFile(new URL('../review/1026_03/auth-integration.json',import.meta.url),JSON.stringify({postgres:'17-alpine',auth:'v2.197.0',productionAccess:false,checks},null,2)+'\n');
  console.log(`Supabase Auth実API: ${checks.length}項目成功`);
}finally{
  for(const container of [auth,pg])try{docker(['rm','-f',container]);}catch{}
  try{docker(['network','rm',name]);}catch{}
}
