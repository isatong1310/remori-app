import { useEffect, type PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';
import { androidNavigation } from '../lib/android-navigation';
import { router, useNavigation } from 'expo-router';
// inactiveはNFCや全画面のOSシートでも起こるため、背景になった時点で閉じる。
export function ScannedPage({close,children,closeOnBackground=true}:PropsWithChildren<{close:()=>void;closeOnBackground?:boolean}>) {
  const navigation=useNavigation();
  useEffect(()=>{
    const blur=navigation.addListener('blur',close);
    const check=(state:string)=>{if(closeOnBackground&&state==='background'&&!(Platform.OS==='android'&&androidNavigation.authenticating)){close();router.replace('/');}};
    const listener=AppState.addEventListener('change',check);
    check(AppState.currentState);
    return()=>{listener.remove();blur();};
  },[close,closeOnBackground,navigation]);
  return children;
}
