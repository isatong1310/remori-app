import test from 'node:test';
import assert from 'node:assert/strict';
import { createVideoNotifier } from './notify.mjs';
import { database } from '../scripts/sim-kizuki/runtime.mjs';

function setup() {
  const db=database(),files=new Map(),calls=[],logs=[];let time=1_800_000_000_000,reply=[{status:'ok',id:'receipt'}],fail=false;
  db.tables.memories=[{id:'trip',owner_id:'owner',page_id:'page',title:'鎌倉の旅'}];
  db.tables.render_jobs=[{id:'job',memory_id:'trip',status:'done',notified_at:null}];
  db.tables.push_tokens=[{token:'ExpoPushToken[test]',owner_id:'owner',updated_at:'first'},{token:'ExpoPushToken[other]',owner_id:'other',updated_at:'first'}];
  const bucket={upload:async(path,body)=>{files.set(path,body);return {};},list:async()=>({data:[...files.keys()].map(path=>({name:path.split('/')[1]}))}),download:async path=>({data:files.has(path)?{text:async()=>files.get(path)}:null}),purge:async paths=>{paths.forEach(path=>files.delete(path));return {};}};
  const notifier=createVideoNotifier({supabase:db,storage:{from:()=>bucket},now:()=>time,log:line=>logs.push(line),fetcher:async(url,options)=>{
    calls.push({url,body:JSON.parse(options.body)});if(fail)throw Error('ExpoPushToken[secret]');return Response.json({data:reply});
  }});
  return {db,files,calls,logs,notifier,job:{id:'job',memory_id:'trip'},reply:value=>{reply=value;},fail:()=>{fail=true;},advance:ms=>{time+=ms;}};
}
test('二つの係が同時に完了しても、持ち主の宛先に一度だけ通知し、動画URLを含めない',async()=>{
  const f=setup();await Promise.all([f.notifier.notify(f.job),f.notifier.notify(f.job)]);await f.notifier.notify(f.job);
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].body.length,1);assert.equal(f.calls[0].body[0].to,'ExpoPushToken[test]');
  assert.deepEqual(f.calls[0].body[0].data,{kind:'video-ready',pageId:'page',ownerId:'owner'});assert.match(f.calls[0].body[0].body,/REMORIにさわって/);assert.ok(f.db.tables.render_jobs[0].notified_at);
  assert.equal([...f.files.values()].some(value=>value.includes('ExpoPushToken')),false);
});
test('未完了・消された旅・通知の宛先なしには送らない',async()=>{
  for(const change of [f=>{f.db.tables.render_jobs[0].status='rendering';},f=>{f.db.tables.memories=[];},f=>{f.db.tables.push_tokens=[];}]){const f=setup();change(f);await f.notifier.notify(f.job);assert.equal(f.calls.length,0);}
});
test('送信時に届かない宛先だけを消す。通信失敗でも完了を保ち、再送も宛先ログも出さない',async()=>{
  const f=setup();f.reply([{status:'error',details:{error:'DeviceNotRegistered'}}]);await f.notifier.notify(f.job);assert.deepEqual(f.db.tables.push_tokens.map(row=>row.owner_id),['other']);
  const g=setup();g.fail();await g.notifier.notify(g.job);await g.notifier.notify(g.job);assert.equal(g.calls.length,1);assert.equal(g.db.tables.render_jobs[0].status,'done');assert.doesNotMatch(g.logs.join(''),/ExpoPushToken|secret/);
});
test('15分後の受領票で届かない宛先を消し、受領票も消す',async()=>{
  const f=setup();await f.notifier.notify(f.job);await f.notifier.checkReceipts();assert.equal(f.calls.length,1);
  f.advance(15*60_000);f.reply({receipt:{status:'error',details:{error:'DeviceNotRegistered'}}});await f.notifier.checkReceipts();assert.equal(f.db.tables.push_tokens.length,1);assert.equal(f.files.size,0);
});
test('再登録した宛先は古い受領票で消さず、未着の受領票は再確認し24時間で消す',async()=>{
  const f=setup();await f.notifier.notify(f.job);f.advance(15*60_000);f.reply({});await f.notifier.checkReceipts();assert.equal(f.files.size,1);
  f.db.tables.push_tokens[0].updated_at='new';f.reply({receipt:{status:'error',details:{error:'DeviceNotRegistered'}}});await f.notifier.checkReceipts();assert.equal(f.db.tables.push_tokens.length,2);assert.equal(f.files.size,0);
  const g=setup();await g.notifier.notify(g.job);g.advance(24*60*60_000);await g.notifier.checkReceipts();assert.equal(g.files.size,0);assert.equal(g.calls.length,1);
});
