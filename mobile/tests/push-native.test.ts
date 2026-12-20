import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { notificationTarget } from '../src/lib/push-response';
import type { PushDevice } from '../src/lib/push-registration';

function load(file:string,mocks:Record<string,unknown>) {
  const exports={} as Record<string,()=>void>;
  const code=ts.transpileModule(readFileSync(new URL(`../src/${file}`,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  runInNewContext(code,{exports,require:(name:string)=>{assert.ok(name in mocks,name);return mocks[name];}});
  return exports;
}
const response=(ownerId='owner')=>({actionIdentifier:'default',notification:{request:{identifier:'ticket',content:{data:{kind:'video-ready',pageId:'page',ownerId}}}}});
function lifecycle() {
  let owner:string|null=null,ready=false,nav=false,last:ReturnType<typeof response>|null=response(),listener:((value:ReturnType<typeof response>)=>void)|null=null;
  let handler: {handleNotification:(notification:ReturnType<typeof response>['notification'])=>Promise<{shouldShowBanner:boolean}>}|null=null;
  const cleanups:(()=>void)[]=[],events:string[]=[],routes:unknown[]=[];
  const exports=load('components/push-lifecycle.tsx',{
    react:{useEffect:(run:()=>void|(()=>void))=>{const cleanup=run();if(cleanup)cleanups.push(cleanup);}},
    'react-native':{AppState:{addEventListener:()=>({remove:()=>{}})}},
    'expo-router':{router:{push:(route:unknown)=>{routes.push(route);events.push('route');}},useRootNavigationState:()=>nav?{key:'root'}:undefined},
    '../lib/auth':{useAuth:()=>({session:owner?{user:{id:owner}}:null,ready})},
    '../lib/use-api':{useAppApi:()=>()=>{throw Error('実通信を呼ばない');}},
    '../lib/push-response':{notificationTarget},
    '../lib/open-grant':{openGrantMemory:{clear:()=>events.push('clearGrant')}},
    '../lib/push-device':{pushRegistration:{sync:async()=>{events.push('sync');}},Notifications:{
      DEFAULT_ACTION_IDENTIFIER:'default',setNotificationHandler:(value:typeof handler)=>{handler=value;},
      addNotificationResponseReceivedListener:(fn:typeof listener)=>{listener=fn;return {remove:()=>{listener=null;}};},
      getLastNotificationResponseAsync:async()=>last,clearLastNotificationResponseAsync:async()=>{last=null;events.push('clearResponse');},
      addPushTokenListener:()=>({remove:()=>{}}),
    }},
  });
  return {events,routes,set:(id:string|null,isReady:boolean,hasNav:boolean)=>{owner=id;ready=isReady;nav=hasNav;},
    render:async()=>{cleanups.splice(0).forEach(fn=>fn());exports.PushLifecycle();await new Promise(yes=>setImmediate(yes));},
    tap:(value=response())=>listener?.(value),last:()=>last,show:()=>handler!.handleNotification(response().notification)};
}
test('冷起動の通知を認証・ナビゲーションの準備後に一度だけ開き、タッチのしるしを消す',async()=>{
  const f=lifecycle();await f.render();assert.equal(f.routes.length,0);assert.ok(f.last());
  f.set(null,true,true);await f.render();assert.equal(f.routes.length,0);assert.ok(f.last());
  f.set('owner',true,true);await f.render();assert.equal(f.routes.length,1);assert.equal(f.last(),null);
  assert.ok(f.events.indexOf('clearGrant')<f.events.indexOf('route'));f.tap();assert.equal(f.routes.length,1);
  assert.equal(JSON.stringify(f.routes[0]),JSON.stringify({pathname:'/p/[pageId]',params:{pageId:'page',visit:'ticket'}}));
});
test('別の持ち主の通知は画面も動画も開かず、前景の通知も出さない',async()=>{
  const f=lifecycle();f.set('other',true,true);await f.render();assert.equal(f.routes.length,0);assert.equal(f.last(),null);
  assert.equal((await f.show()).shouldShowBanner,false);
  f.set('owner',true,true);await f.render();assert.equal((await f.show()).shouldShowBanner,true);f.tap();assert.equal(f.routes.length,1);
});
test('Androidは本人の選択後だけチャンネル→端末の許可。拒否済みならOSを繰り返し開かない',async()=>{
  let device!:PushDevice;const calls:string[]=[];let canAskAgain=true;
  load('lib/push-device.ts',{
    'react-native':{Platform:{OS:'android'}},'expo-constants':{__esModule:true,default:{expoConfig:{extra:{eas:{projectId:'project'}}}}},
    './session-storage':{sessionStorage:{}},'./push-registration':{PushRegistration:class{constructor(_store:unknown,value:PushDevice){device=value;}}},
    'expo-notifications':{AndroidImportance:{DEFAULT:3},IosAuthorizationStatus:{PROVISIONAL:3},
      setNotificationChannelAsync:async()=>{calls.push('channel');},getPermissionsAsync:async()=>({granted:false,canAskAgain}),requestPermissionsAsync:async()=>{calls.push('permission');return {granted:true};},
      getExpoPushTokenAsync:async({projectId}:{projectId:string})=>{assert.equal(projectId,'project');calls.push('token');return {data:'ExpoPushToken[mock]'};},
    },
  });
  assert.deepEqual(calls,[]);assert.equal(await device.request(),true);assert.deepEqual(calls,['channel','permission']);
  assert.equal(await device.token(),'ExpoPushToken[mock]');canAskAgain=false;assert.equal(await device.request(),false);assert.equal(calls.filter(value=>value==='permission').length,1);
});
