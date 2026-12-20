import { useState } from 'react';
import { AccountMenu, DeleteAccount, DeletedAccount } from './account';
import { HomeEntry } from './registration-views';
import { SignIn } from './sign-in';
import { AccountDeletion } from '../lib/account';
import type {CallApi} from '../lib/api';
export const ACCOUNT_SCREENS=['account-home','account-menu','account-delete','account-failed','account-cleanup','account-done'];
export function AccountReview({initial,back}:{initial:string;back?:()=>void}){
  const [stage,setStage]=useState(initial),[signedOut,setSignedOut]=useState(false);
  const [controller]=useState(()=>{let calls=0,cleanups=0;return new AccountDeletion({api:(async()=>{calls++;await new Promise(r=>setTimeout(r,100));if(initial==='account-failed'&&calls===1)throw new Error('途中で止まってしまったよ。少ししてから、もう一度ためしてね');return {ok:true};}) as CallApi,cleanup:async()=>{cleanups++;if(initial==='account-cleanup'&&cleanups===1)throw new Error('この端末のログインを、もう一度確かめてね。');setSignedOut(true);}});});
  if(stage==='account-done')return <DeletedAccount/>;
  if(stage==='signed-out')return <SignIn preview/>;
  if(stage==='account-home')return <HomeEntry scan={()=>{}} signOut={()=>setStage('signed-out')} account={()=>setStage('account-menu')}/>;
  if(stage==='account-menu')return <AccountMenu email="you@example.com" back={back??(()=>setStage('account-home'))} remove={()=>setStage('account-delete')} logout={async()=>{setSignedOut(true);setStage('signed-out');}}/>;
  return <DeleteAccount controller={controller} email={signedOut?'':'you@example.com'}/>;
}
