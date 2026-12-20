import { Pressable } from './feedback-pressable';
import { useState, type ReactNode } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

// Androidの標準全画面は別Activityを開き、AppStateがbackgroundになる。
// 同じActivity内のModalに動画を移し、本を閉じる判定を常に有効にしておく。
export function FullscreenVideo({ children }: { children: (fullscreen: boolean) => ReactNode }) {
  const [fullscreen, setFullscreen] = useState(false);
  const button = (expanded: boolean) => <Pressable
    accessibilityRole="button" accessibilityLabel={expanded ? '全画面を閉じる' : '全画面で見る'}
    onPress={() => setFullscreen(!expanded)} style={styles.button}
  ><Svg width={22} height={22} viewBox="0 0 24 24" aria-hidden>
    <Path d={expanded ? 'M5 5L19 19M19 5L5 19' : 'M9 3H3V9M15 3H21V9M3 15V21H9M21 15V21H15'} stroke="#fff" strokeWidth={2} fill="none" />
  </Svg></Pressable>;
  // 同じplayerを2つのVideoViewへ同時に接続しない。再生位置は親のplayerが持つ。
  return <>
    {!fullscreen && <>{children(false)}{button(false)}</>}
    <Modal visible={fullscreen} animationType="none" presentationStyle="fullScreen" supportedOrientations={['portrait', 'landscape']} onRequestClose={() => setFullscreen(false)}>
      <SafeAreaProvider><SafeAreaView style={styles.fullscreen}><View style={styles.fullscreen}>{fullscreen && children(true)}{button(true)}</View></SafeAreaView></SafeAreaProvider>
    </Modal>
  </>;
}
const styles = StyleSheet.create({
  fullscreen: { flex: 1, backgroundColor: '#000' },
  button: { position: 'absolute', right: 8, top: 8, width: 44, height: 44, borderRadius: 22, backgroundColor: '#0009', alignItems: 'center', justifyContent: 'center' },
});
