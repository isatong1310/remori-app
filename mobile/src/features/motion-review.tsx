import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { LoadingGate, ScreenSkeleton } from '../components/loading';
import { Button, Screen, Text } from '../components/ui';
export function MotionReview({ screen }: { screen: string }) {
  const [waiting, setWaiting] = useState(true);
  const delay = screen === 'motion-fast' ? 100 : 1800;
  useEffect(() => { const timer = setTimeout(() => setWaiting(false), delay); return () => clearTimeout(timer); }, [delay]);
  if (screen.startsWith('motion-frame-')) return <ScreenSkeleton frameMs={Number(screen.slice('motion-frame-'.length))} />;
  if (screen === 'motion-account') return <ScreenSkeleton shape="account" book={false} />;
  return <LoadingGate loading={waiting}><Screen title="旅の本"><View testID="loaded-content"><Text>この旅のつづき</Text></View><Button onPress={() => setWaiting(true)}>確かめる</Button></Screen></LoadingGate>;
}
