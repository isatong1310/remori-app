import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/lib/api';
import { parseHome } from '../src/lib/home';
import { saveSelfName, SelfNamePrompts, validSelfName } from '../src/lib/self-name';

function storage() {
  const values = new Map<string,string>();
  return { values, getItem:async (key:string)=>values.get(key)??null, setItem:async(key:string,value:string)=>{values.set(key,value);}, removeItem:async(key:string)=>{values.delete(key);} };
}
test('本人の名前は空白を除いて見た目で1〜12文字。絵文字と結合文字を分断しない',()=>{
  for (const segmenter of [Intl.Segmenter, undefined]) {
    const original=Intl.Segmenter;
    Object.defineProperty(Intl,'Segmenter',{configurable:true,writable:true,value:segmenter});
    try {
      assert.equal(validSelfName('  '),false);
      for(const unit of ['あ','か\u3099','🇯🇵']) {
        assert.equal(validSelfName(` ${unit.repeat(12)} `),true);
        assert.equal(validSelfName(unit.repeat(13)),false);
      }
      const family = '👨‍👩‍👧‍👦';
      assert.equal(validSelfName(family.repeat(5)),true);
      assert.equal(validSelfName(family.repeat(6)),false);
      assert.equal(validSelfName(` ${family.repeat(5)}${'あ'.repeat(5)} `),true);
      assert.equal(validSelfName(`${family.repeat(5)}${'あ'.repeat(6)}`),false);
      assert.equal(validSelfName(family.repeat(12)),false);
    } finally { Object.defineProperty(Intl,'Segmenter',{configurable:true,writable:true,value:original}); }
  }
});
test('本人の名前をBearerで送り、400のサーバーの言葉を保つ',async()=>{
  let invalid=false;
  const api=createApi({auth:{getSession:async()=>({access_token:'test',expires_at:9999999999,user:{id:'owner'}}),refreshSession:async()=>null,unauthorized:async()=>{}},fetcher:async(url,init)=>{
    assert.equal(url,'https://remori.jp/api/owner/self-name');
    assert.equal(init?.method,'POST');
    assert.equal(new Headers(init?.headers).get('authorization'),'Bearer test');
    assert.deepEqual(JSON.parse(String(init?.body)),{name:'あおい'});
    return Response.json(invalid?{error:'12文字までの名前で、教えてね。'}:{ok:true},{status:invalid?400:200});
  }});
  await saveSelfName(api,' あおい ');
  invalid=true;
  await assert.rejects(saveSelfName(api,'あおい'),{status:400,message:'12文字までの名前で、教えてね。'});
});
test('未設定だけ一度案内する。再起動・同時読み込み・別の持ち主を区別し、名前は記録しない',async()=>{
  const store=storage(),prompts=new SelfNamePrompts(store);
  assert.equal(await prompts.claim('a',undefined),false);
  assert.equal(await prompts.claim('a','あおい'),false);
  assert.equal(store.values.size,0);
  assert.deepEqual(await Promise.all([prompts.claim('a',null),prompts.claim('a',null)]),[true,false]);
  assert.equal(await new SelfNamePrompts(store).claim('a',null),false);
  assert.equal(await prompts.claim('b',null),true);
  assert.deepEqual([...store.values.values()],['shown','shown']);
});
test('中断した読み込みでは案内済みにしない',async()=>{
  const store=storage(),controller=new AbortController();
  const prompts=new SelfNamePrompts({...store,getItem:async()=>{controller.abort();return null;}});
  assert.equal(await prompts.claim('a',null,controller.signal),false);
  assert.equal(store.values.size,0);
});
test('端末への記録中に画面を離れたら、次に案内できるよう戻す',async()=>{
  const store=storage(),controller=new AbortController();
  const prompts=new SelfNamePrompts({...store,setItem:async(key,value)=>{await store.setItem(key,value);controller.abort();}});
  assert.equal(await prompts.claim('a',null,controller.signal),false);
  assert.equal(store.values.size,0);
  assert.equal(await new SelfNamePrompts(store).claim('a',null),true);
});
test('ホームのselfNameは未配信・未設定・設定済みを区別する',()=>{
  const home={bookCount:0,books:[],remoriName:'リモリ',reflection:null};
  assert.equal(parseHome(home).selfName,undefined);
  assert.equal(parseHome({...home,selfName:null}).selfName,null);
  assert.equal(parseHome({...home,selfName:'あおい'}).selfName,'あおい');
  assert.throws(()=>parseHome({...home,selfName:42}));
});
