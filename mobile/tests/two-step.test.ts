import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { createApi } from '../src/lib/api';

function harness(saved: string | null = null) {
  let value = saved;
  const exports = {} as typeof import('../src/lib/two-step-proof');
  const code = ts.transpileModule(readFileSync(new URL('../src/lib/two-step-proof.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  runInNewContext(code,{exports,atob,Date,require(name:string){assert.equal(name,'./session-storage');return{sessionStorage:{getItem:async()=>value,setItem:async(_key:string,next:string)=>{value=next;},removeItem:async()=>{value=null;}}};}});
  return {api:exports,stored:()=>value};
}
const encoded=(value:unknown)=>Buffer.from(JSON.stringify(value)).toString('base64url');
const session=(sid='session-1',uid='owner')=>({access_token:`header.${encoded({session_id:sid})}.signature`,user:{id:uid}} as Parameters<ReturnType<typeof harness>['api']['twoStepProof']>[0]);
const proof=(exp=Date.now()/1000+3600)=>`${encoded({purpose:'complete',uid:'owner',sid:'session-1',exp})}.signature`;
test('2段階のしるしは同じ人・同じセッションだけに付け、更新されたJWTでも維持',async()=>{
  const h=harness(proof());assert.equal(await h.api.twoStepProof(session()),h.stored());
  assert.equal(await h.api.twoStepProof(session('session-2')),null);
  assert.equal(await h.api.twoStepProof(session('session-1','other')),null);
  assert.equal(await h.api.twoStepProof(null),null);
});
test('期限切れ・壊れたしるし・ログアウトでは通常ログインにしない',async()=>{
  assert.equal(await harness(proof(Date.now()/1000-1)).api.twoStepProof(session()),null);
  assert.equal(await harness('broken').api.twoStepProof(session()),null);
  const h=harness();await h.api.storeTwoStepProof(proof());assert(await h.api.twoStepProof(session()));await h.api.storeTwoStepProof(null);assert.equal(await h.api.twoStepProof(session()),null);assert.equal(h.stored(),null);
});
test('通常APIには2段階とREMORIのしるしを別々に付け、cookieを使わない',async()=>{
  const current={access_token:'jwt',user:{id:'owner'},expires_at:Date.now()/1000+3600,twoStep:'two-step-proof'};
  const api=createApi({auth:{getSession:async()=>current,refreshSession:async()=>current,unauthorized:async()=>{}},fetcher:async(_url,options)=>{
    const headers=new Headers(options?.headers);assert.equal(headers.get('x-remori-auth'),'two-step-proof');assert.equal(headers.get('x-remori-open'),'tag-proof');assert.equal(options?.credentials,'omit');return Response.json({ok:true});
  }});
  assert.deepEqual(await api('/api/home',{proof:'tag-proof'}),{ok:true});
});
