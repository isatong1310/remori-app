import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEvent } from 'expo';
import { VideoPlaybackError } from './video-playback-error';
import { FullscreenVideo } from './fullscreen-video';
import { suspendFeedback } from '../lib/feedback';
// この部品は持ち主の本のPageFlowでだけ使う。画面の外・背景では再生を止める。
export function TripVideo({ uri, title, refresh }: { uri:string; title:string; refresh?:()=>Promise<void> }) {
  const [attempt,setAttempt]=useState(0);
  return <Player key={`${uri}:${attempt}`} uri={uri} title={title} retry={async()=>{await refresh?.();setAttempt(value=>value+1);}}/>;
}
function Player({ uri, title, retry }: { uri:string; title:string; retry:()=>Promise<void> }) {
  const player=useVideoPlayer(uri);
  const {status}=useEvent(player,'statusChange',{status:player.status});
  useEffect(()=>{
    let resume:(()=>void)|undefined;
    const changed=({isPlaying}:{isPlaying:boolean})=>{if(isPlaying){resume??=suspendFeedback();}else{resume?.();resume=undefined;}};
    const subscription=player.addListener('playingChange',changed); changed({isPlaying:player.playing});
    return()=>{subscription.remove();resume?.();};
  },[player]);
  useFocusEffect(useCallback(()=>()=>{try{player.pause();}catch{}},[player]));
  useEffect(()=>{const listener=AppState.addEventListener('change',(state)=>{if(state!=='active')player.pause();});return()=>listener.remove();},[player]);
  const surface=()=><><VideoView accessibilityLabel={`${title}の思い出の動画`} player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls fullscreenOptions={{enable:Platform.OS!=='android'}} allowsPictureInPicture={false} playsInline surfaceType="textureView" />{status==='error'&&<VideoPlaybackError retry={retry}/>}</>;
  return Platform.OS==='android'?<FullscreenVideo>{surface}</FullscreenVideo>:surface();
}
