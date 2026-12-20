import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/lib/api';
import { applyChangeReaction, confirmChange, retryFinding } from '../src/lib/change-confirmation';
import { parseHome, type HomeData } from '../src/lib/home';
import { parseKizuki, type ChangeReaction } from '../src/lib/talk';

const fixture=():HomeData=>({bookCount:0,books:[],reflection:null,remoriName:'リモリ',selfName:'あおい',kizuki:{talk:{state:'none'},questions:[],changes:['変化'],changeItems:[{key:'one',text:'変化',reaction:null}]}});
const apiFor=(fetcher:typeof fetch)=>createApi({fetcher,auth:{getSession:async()=>({access_token:'test',expires_at:9999999999,user:{id:'owner'}}),refreshSession:async()=>null,unauthorized:async()=>{}}});

test('changeItemsだけから候補を受け取る。違うの回答と余分なデータを持ち越さない',()=>{
  const data=fixture().kizuki!;
  const parsed=parseKizuki({...data,changes:['古い本文'],changeItems:[{key:'one',text:'本文',reaction:'yes',secret:'秘密'},{key:'no',text:'違う本文',reaction:'no'}]})!;
  assert.deepEqual(parsed.changeItems,[{key:'one',text:'本文',reaction:'yes'}]);
  assert.deepEqual(parsed.changes,['本文']);
  for(const changeItems of [[{key:'',text:'本文',reaction:null}],[{key:'one',text:'本文',reaction:'maybe'}],[...data.changeItems!,...data.changeItems!]]) assert.throws(()=>parseKizuki({...data,changeItems}));
  assert.deepEqual(parseKizuki({...data,changeItems:undefined})?.changes,['変化']);
});

test('言い直し後の糸と再確認の結果はサーバーの確かめた内容を使う。失敗を自動再送しない',async()=>{
  const kizuki={...fixture().kizuki,connections:[{id:'l',from:'a',to:'b',text:'皆が歩きやすい状態',confirmed:true,corrected:true}]};
  const requests:unknown[]=[];
  const api=apiFor(async(_url,init)=>{requests.push(JSON.parse(String(init?.body)));return Response.json({ok:true,kizuki});});
  const corrected=await confirmChange(api,'proof','insight:id','partly',undefined,undefined,'皆が歩きやすい状態','meaning');
  assert.ok(corrected.accepted && corrected.kizuki?.connections?.[0].corrected);
  assert.equal((await retryFinding(api,'proof')).kizuki.connections?.[0].text,'皆が歩きやすい状態');
  assert.deepEqual(requests[1],{kind:'retry_insight'});
  let calls=0;
  await assert.rejects(retryFinding(apiFor(async()=>{calls++;return Response.json({error:'上限'},{status:409});}),'proof'),{status:409});
  assert.equal(calls,1);
});
test('3つの答えをBearerとREMORIのしるしで送る。保存後と再読込の結果が一致する',async()=>{
  for(const reaction of ['yes','partly','no'] as ChangeReaction[]) {
    let stored=fixture();
    const api=apiFor(async(url,init)=>{
      assert.equal(new Headers(init?.headers).get('authorization'),'Bearer test');
      assert.equal(new Headers(init?.headers).get('x-remori-open'),'proof');
      assert.equal(url,'https://remori.jp/api/kizuki');
      assert.equal(init?.method,'POST');
      assert.deepEqual(JSON.parse(String(init?.body)),{kind:'react',key:'one',reaction});
      stored=applyChangeReaction(stored,'one',reaction);
      return Response.json({ok:true});
    });
    assert.deepEqual(await confirmChange(api,'proof','one',reaction),{accepted:true});
    assert.deepEqual(parseHome(stored).kizuki,applyChangeReaction(fixture(),'one',reaction).kizuki);
    assert.equal(stored.kizuki!.changeItems!.length,reaction==='no'?0:1);
    assert.equal(fixture().kizuki!.changeItems![0].reaction,null);
  }
});
test('409では古いカードを無効にしてからGET /api/homeを一度だけ読み直す',async()=>{
  const paths:string[]=[],controller=new AbortController(); let invalidated=false;
  const latest=applyChangeReaction(fixture(),'one','no');
  const api=apiFor(async(url,init)=>{
    paths.push(String(url)); assert.equal(new Headers(init?.headers).get('x-remori-open'),'proof');
    if(paths.length===1)return Response.json({error:'その気づきは、もう新しくなっているみたい。ホームを開き直してね'},{status:409});
    assert.ok(invalidated); return Response.json(latest);
  });
  const result=await confirmChange(api,'proof','one','yes',controller.signal,()=>{invalidated=true;});
  assert.equal(result.accepted,false);
  if(!result.accepted) assert.deepEqual(result.home.kizuki?.changeItems,[]);
  assert.deepEqual(paths,['https://remori.jp/api/kizuki','https://remori.jp/api/home']);
});
test('409後の読み直し失敗・403・通信切断で成功にせず再送もしない',async()=>{
  for(const status of [403,500,409]) {
    let calls=0;
    const api=apiFor(async()=>{calls++;return Response.json({error:'サーバーの言葉'},{status:calls===1?status:503});});
    await assert.rejects(confirmChange(api,'proof','one','no'),{message:'サーバーの言葉',status:status===409?503:status});
    assert.equal(calls,status===409?2:1);
  }
  await assert.rejects(confirmChange(apiFor(async()=>{throw new TypeError('offline');}),'proof','one','yes'),{status:0});
});

test('記憶ノートの言い直しを本人の回答と一緒に送り、画面にも同じ言葉を残す', async () => {
  const data = fixture();
  data.kizuki!.changeItems = [{ key: 'note:one', text: 'ひとりが好きなのかも', reaction: null }];
  const words = '誰かと一緒に、静かに過ごしたかった。';
  const api = apiFor(async (_url, init) => {
    assert.deepEqual(JSON.parse(String(init?.body)), { kind: 'react', key: 'note:one', reaction: 'partly', words });
    return Response.json({ ok: true });
  });
  assert.deepEqual(await confirmChange(api, 'proof', 'note:one', 'partly', undefined, undefined, words), { accepted: true });
  const next = applyChangeReaction(data, 'note:one', 'partly', words);
  assert.deepEqual(parseHome(next).kizuki!.changeItems, [{ key: 'note:one', text: words, ownWords: words, reaction: 'partly' }]);
  assert.deepEqual(applyChangeReaction(data, 'note:one', 'no').kizuki!.changeItems, []);
  assert.equal(data.kizuki!.changeItems[0].reaction, null);
});
