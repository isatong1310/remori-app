import { CharacterMotion } from '../components/motion';
import { LoadingGate, LoadingScreen } from '../components/loading';
import { Pressable } from '../components/feedback-pressable';
import { useState, useSyncExternalStore } from 'react';
import { Linking, View } from 'react-native';
import Constants from 'expo-constants';
import { Redirect, router } from 'expo-router';
import { Button, ErrorLine, Heading, Hero, Note, Pouch, Screen, Text } from '../components/journey-ui';
import { AccountDeletion } from '../lib/account';
import { accountLinks, accountVersionLabel, openAccountLink } from '../lib/account-info';
import { clearAccountMedia } from '../lib/account-media';
import { useAuth } from '../lib/auth';
import { useAppApi } from '../lib/use-api';
import { usePageAction } from '../lib/use-action';
import { SignIn } from './sign-in';
import { SelfName } from './self-name';
import type { CallApi } from '../lib/api';
import { theme as t } from '../theme';
export function AccountMenu({email,logout,back,remove,editName}:{email:string;logout:()=>Promise<void>;back:()=>void;remove:()=>void;editName?:()=>void}) {
  const action=usePageAction();
  const versionLabel=accountVersionLabel(Constants.expoConfig);
  return <CharacterMotion gesture="profile" style={{flex:1}}><Screen title="アカウント" showBook={false} blockBack={action.busy} onBack={action.busy?undefined:back}>
    <Heading>アカウント</Heading><Note>{email} でログイン中</Note>
    {editName && <Button secondary disabled={action.busy} onPress={editName}>呼び名を変える</Button>}
    <Button secondary busy={action.busy} onPress={()=>void action.run(logout)}>ログアウト</Button><ErrorLine>{action.error}</ErrorLine>
    <View style={{alignItems:'center'}}>
      {accountLinks.map(link=><Pressable key={link.url} accessibilityRole="link" accessibilityLabel={link.label} accessibilityState={{disabled:action.busy}} disabled={action.busy}
        onPress={()=>void action.run(()=>openAccountLink(link,url=>Linking.openURL(url)))}
        style={{minWidth:44,minHeight:44,paddingHorizontal:8,paddingVertical:10,alignItems:'center',justifyContent:'center',alignSelf:'stretch',opacity:action.busy?0.5:1}}>
        <Text style={{fontSize:12,lineHeight:20.4,color:t.color.muted,textAlign:'center',textDecorationLine:'underline'}}>{link.label}</Text>
      </Pressable>)}
      <Text accessibilityLabel={versionLabel} style={{fontSize:12,lineHeight:20.4,color:t.color.muted,textAlign:'center',marginTop:10}}>{versionLabel}</Text>
    </View>
    <View style={{borderTopWidth:1,borderColor:t.color.line,paddingTop:18}}><Button secondary disabled={action.busy} onPress={remove}>アカウントを消す</Button></View>
  </Screen></CharacterMotion>;
}
// 設定から来た人は同じ画面へ戻る。直接開いたときにも行き止まりにしない。
export function backToSettings(){if(router.canGoBack())router.back();else router.replace('/?tab=me');}
export function AccountEntry(){
  const {session,ready,signOut}=useAuth();
  const api=useAppApi();
  return <LoadingGate loading={!ready} shape="account" book={false}>{!session?<SignIn/>:<AccountSettings key={session.user.id} api={api} email={session.user.email??''} back={backToSettings} remove={()=>router.push('/account/delete')} logout={async()=>{await signOut();router.replace('/');}}/>}</LoadingGate>;
}
export function AccountSettings({api,...menu}:Omit<Parameters<typeof AccountMenu>[0],'editName'>&{api:CallApi;userId?:string}) {
  const [editing,setEditing]=useState(false);
  return editing ? <SelfName account api={api} back={()=>setEditing(false)} done={async()=>setEditing(false)}/> : <AccountMenu {...menu} editName={()=>setEditing(true)}/>;
}
export function AccountDeleteEntry(){
  const {session,ready,signOut}=useAuth(),api=useAppApi();
  const [accepted,setAccepted]=useState<{id:string;email:string}|null>(null);
  if(!ready)return <LoadingScreen shape="account" book={false}/>;
  // 削除のURLではログインさせない。別の人に削除確認を引き継がない。
  if((!session&&!accepted)||(accepted&&session&&accepted.id!==session.user.id))return <Redirect href="/"/>;
  const owner=accepted??{id:session!.user.id,email:session!.user.email??''};
  return <AuthenticatedDeletion key={owner.id} owner={owner} api={api} signOut={()=>signOut({localOnly:true})} accepted={()=>setAccepted(owner)}/>;
}
function AuthenticatedDeletion({owner,api,signOut,accepted}:{owner:{id:string;email:string};api:ReturnType<typeof useAppApi>;signOut:()=>Promise<void>;accepted:()=>void}) {
  // acceptedは成功後もこの所有者を表示するためだけに使う。送信・片付けは初回の構成を保つ。
  const [controller]=useState(()=>new AccountDeletion({api,accepted,cleanup:async()=>{try{await clearAccountMedia(owner.id);}finally{await signOut();}}}));
  return <DeleteAccount controller={controller} email={owner.email}/>;
}
export function DeletedAccount(){
  // 完了後は画面のボタンもAndroidの戻るも、削除の履歴を置き換えて離れる。
  const home=()=>router.replace('/');
  return <Screen title="アカウントを消す" showBook={false} onBack={home} footer={<Button onPress={home}>はじめの画面へ</Button>}><Heading>消したよ。</Heading><Hero mood="normal" size="small"/><Pouch><Text style={{lineHeight:28.8}}>思い出の記録と、ログインのアカウントを消したよ。</Text><Text style={{fontSize:16,lineHeight:28.8,color:t.color.muted,marginTop:8}}>REMORIは、だれのものでもない状態に戻ったよ。また使うときは、REMORIの底にタッチしてね。</Text></Pouch></Screen>;
}
const removed=['思い出の記録（日付・場所・思い出の名前）','えらんだ写真と動画、思い出の動画','REMORIとの会話と「この思い出のあなた」','REMORIが覚えていること、REMORIの呼び名','ログインのアカウント'];
export function DeleteAccount({controller,email}:{controller:AccountDeletion;email:string}){
  const state=useSyncExternalStore(controller.subscribe,controller.getSnapshot,controller.getSnapshot);
  if(state.done)return <DeletedAccount/>;
  if(state.remoteDeleted)return <Screen title="アカウントを消す" showBook={false} blockBack={state.busy} footer={!state.busy?<Button onPress={()=>void controller.remove()}>この端末のログインを消す</Button>:undefined}><Heading>端末のログインを、{'\n'}消しているよ…</Heading><ErrorLine>{state.error}</ErrorLine></Screen>;
  return <Screen title="アカウントを消す" showBook={false} blockBack={state.busy} onBack={state.busy?undefined:()=>router.back()} footer={<><Button disabled={!state.checked} busy={state.busy} onPress={()=>void controller.remove()}>{state.busy?'消しているよ…':'アカウントを消す'}</Button><Note>{email} でログイン中</Note></>}>
    <Heading>アカウントを、{'\n'}消しますか？</Heading><Hero mood="think" size="small"/>
    <Pouch><Text style={{lineHeight:28.8}}>消えるもの</Text><View style={{marginTop:6}}>{removed.map(words=><View key={words} style={{flexDirection:'row',gap:6}}><Text style={{fontSize:12,lineHeight:20.4}}>•</Text><Text style={{fontSize:12,lineHeight:20.4,flex:1}}>{words}</Text></View>)}</View><Text style={{fontSize:16,lineHeight:28.8,color:t.color.muted,marginTop:10}}>アプリの中の本も消えるよ。手元のREMORIは残り、だれのものでもない状態に戻るよ。</Text></Pouch>
    <Pressable accessibilityRole="checkbox" accessibilityLabel="消したら、もとに戻せないことを確かめた" accessibilityState={{checked:state.checked,disabled:state.busy}} disabled={state.busy} onPress={()=>controller.check(!state.checked)} style={{minHeight:44,flexDirection:'row',gap:8,alignItems:'center',alignSelf:'center'}}><View style={{width:16,height:16,borderWidth:1,borderColor:t.color.muted,borderRadius:2,backgroundColor:state.checked?t.color.action:'#fff',alignItems:'center',justifyContent:'center'}}>{state.checked&&<Text style={{fontSize:12,lineHeight:14,color:'#fff'}}>✓</Text>}</View><Text style={{fontSize:12,lineHeight:20.4,flexShrink:1}}>消したら、もとに戻せないことを確かめた</Text></Pressable><ErrorLine>{state.error}</ErrorLine>
  </Screen>;
}
