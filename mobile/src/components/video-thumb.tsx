import { useVideoPlayer, VideoView } from 'expo-video';
import { StyleSheet } from 'react-native';
// 選択した動画の最初の場面だけを見せる。自動再生・音・全画面への導線は付けない。
export function VideoThumb({ uri }: { uri:string }) {
  const player = useVideoPlayer(uri,(video) => { video.muted=true; });
  return <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls={false} fullscreenOptions={{enable:false}} contentFit="cover" surfaceType="textureView" pointerEvents="none" />;
}
