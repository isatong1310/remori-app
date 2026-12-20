import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SourceTextModule, SyntheticModule } from 'node:vm';
import ts from 'typescript';

async function load(path, mocks) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const mod = new SourceTextModule(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText);
  await mod.link(name => {
    assert.ok(name in mocks, name);
    return new SyntheticModule(Object.keys(mocks[name]), function() { for (const [key, value] of Object.entries(mocks[name])) this.setExport(key,value); });
  });
  await mod.evaluate(); return mod.namespace;
}
const jsonError = (status,error,errorCode) => Response.json({error,errorCode},{status});
async function fixture(status, { owner='owner', race=false, fail=false, missingIndex=false }={}) {
  let row={id:'trip',page_id:'page',owner_id:owner,status}; const log=[];
  const supabase={from(table){assert.equal(table,'memories');let deleting=false;const filters=[];
    const matches=()=>row && filters.every(([column,values])=>values.includes(row[column]));
    const q={select(){return q;},eq(column,value){filters.push([column,[value]]);return q;},in(column,values){filters.push([column,values]);return q;},
      delete(){deleting=true;return q;},maybeSingle(){return Promise.resolve({data:matches()?{...row}:null,error:null});},
      then(resolve){assert.ok(deleting);if(race)row.status='served';log.push(filters);const data=matches()?[{id:row.id}]:[];if(data.length&&!fail)row=null;return Promise.resolve({data,error:fail?Error('DB failed'):null}).then(resolve);}};return q;}};
  const erased=[];
  const mediaStorage={markErasure:async()=>({error:null}),eraseTrip:async id=>{assert.equal(row,null);erased.push(id);}};
  const {deleteUnboundTrip}=await load('./delete-trip.ts',{'server-only':{},'./clients':{supabase},'./storage':{mediaStorage},'./home':{resolveIndexPageId:async()=>missingIndex?null:'page'},'./api':{jsonError}});
  return {run:(ref='index_test')=>deleteUnboundTrip('owner',ref),row:()=>row,log,erased};
}
test('本人の結ぶ前4状態を削除。所有者と状態はDELETEにも付く',async()=>{
  for(const status of ['registered','collecting','cooking','simmering']){const f=await fixture(status);assert.equal((await f.run()).status,200);assert.equal(f.row(),null);assert.deepEqual(f.erased,['trip']);assert.deepEqual(f.log[0],[['id',['trip']],['owner_id',['owner']],['status',['registered','collecting','cooking','simmering']]]);}
});
test('他人・未登録・結んだ旅は消さない（errorCode付き）',async()=>{
  for(const [status,options,expected] of [['served',{},'ALREADY_BOUND'],['collecting',{owner:'other'},'MISSING'],['collecting',{missingIndex:true},'MISSING']]){const f=await fixture(status,options);const response=await f.run();assert.equal((await response.json()).errorCode,expected);assert.ok(f.row());assert.equal(f.log.length,0);}
});
test('読んだ直後に別端末が結んでも消さない。DB失敗を成功扱いしない',async()=>{
  const f=await fixture('simmering',{race:true});assert.equal((await(await f.run('page')).json()).errorCode,'TRIP_CHANGED');assert.equal(f.row().status,'served');
  assert.deepEqual(f.erased,[]);
  const failure=await fixture('cooking',{fail:true});await assert.rejects(failure.run);assert.ok(failure.row());
});
test('DELETE routeはログインとconfirm:trueを要求し、障害にもerrorCodeを返す',async()=>{
  const {z}=await import('zod');let signedIn=false,called=0,fail=false;
  const {DELETE}=await load('../../app/api/trips/[tripId]/route.ts',{'zod':{z},'@/lib/server/auth':{currentUser:async()=>signedIn?{id:'owner'}:null},'@/lib/server/api':{jsonError,parseBody:async(req,schema)=>schema.safeParse(req.headers.get('content-type')==='application/json'?await req.json():null)},'@/lib/server/delete-trip':{deleteUnboundTrip:async()=>{called++;if(fail)throw Error('offline');return Response.json({ok:true});}}});
  const run=(body,content='application/json')=>DELETE(new Request('https://example.test/api/trips/index_test',{method:'DELETE',headers:{'content-type':content},body:JSON.stringify(body)}),{params:Promise.resolve({tripId:'index_test'})});
  assert.equal((await(await run({confirm:true})).json()).errorCode,'SIGNED_OUT');signedIn=true;
  for(const [body,content] of [[{},'application/json'],[{confirm:false},'application/json'],[{confirm:true},'text/plain']])assert.equal((await(await run(body,content)).json()).errorCode,'CONFIRM_REQUIRED');
  assert.equal(called,0);assert.equal((await run({confirm:true})).status,200);fail=true;assert.equal((await(await run({confirm:true})).json()).errorCode,'DELETE_FAILED');
});
