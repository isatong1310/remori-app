import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { suspendFeedback } from '../lib/feedback';
import { VideoPlaybackError } from './video-playback-error';
export function TripVideo({ uri, title, refresh }: { uri:string; title:string; refresh?:()=>Promise<void> }) {
  const [attempt,setAttempt]=useState(0);
  return <Player key={`${uri}:${attempt}`} uri={uri} title={title} retry={async()=>{await refresh?.();setAttempt(value=>value+1);}}/>;
}
function Player({ uri, title, retry }: { uri:string; title:string; retry:()=>Promise<void> }) {
  const [failed,setFailed]=useState(false);
  const video=useRef<HTMLVideoElement>(null);
  const resume=useRef<(()=>void)|null>(null);
  const stopped=()=>{resume.current?.();resume.current=null;};
  useFocusEffect(useCallback(()=>{const element=video.current;return()=>element?.pause();},[]));
  useEffect(()=>{const element=video.current;const pause=()=>{if(document.hidden)element?.pause();};document.addEventListener('visibilitychange',pause);return()=>{element?.pause();stopped();document.removeEventListener('visibilitychange',pause);};},[]);
  return <><video ref={video} src={uri} controls playsInline preload="metadata" onPlay={()=>{resume.current??=suspendFeedback();}} onPause={stopped} onEnded={stopped} onError={()=>{stopped();setFailed(true);}} aria-label={`${title}の思い出の動画`} style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'contain'}} />{failed&&<VideoPlaybackError retry={retry}/>}</>;
}
