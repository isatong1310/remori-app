import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { LoadingGate } from '../components/loading';
import { StartupBoundary, StartupScene } from '../components/startup-screen';
import { Button } from '../components/ui';
import { SignIn } from './sign-in';

// 本番の境界・素材・補間を使い、APIにつながず起動時間だけを変える。
export function StartupReview({ screen }: { screen: string }) {
  const [waiting, setWaiting] = useState(true), [again, setAgain] = useState(false);
  const delay = screen === 'startup-fast' ? 100 : screen === 'startup-boundary' ? 300 : 2400;
  useEffect(() => {
    const timer = setTimeout(() => setWaiting(false), delay);
    return () => clearTimeout(timer);
  }, [delay]);
  if (screen.startsWith('startup-frame-')) {
    const ms = Number(screen.slice('startup-frame-'.length));
    return <View style={s.root}><StartupScene expanded={ms >= 0} frameMs={Math.max(0, ms)} /></View>;
  }
  if (screen === 'startup-reveal') return <View style={s.root}><SignIn preview /><StartupScene expanded frameMs={1600} revealFrame={.45} /></View>;
  if (screen === 'startup-reduced') return <View style={s.root}><StartupScene expanded /></View>;
  return <StartupBoundary ready>
    <LoadingGate loading={waiting} shape="home">
      {screen === 'startup-nested' ? <Nested /> : <LoadingGate loading={again}>
        <View testID="startup-destination" style={s.root}><SignIn preview /><View style={s.retry}><Button onPress={() => setAgain(true)}>読み込みを再確認</Button></View></View>
      </LoadingGate>}
    </LoadingGate>
  </StartupBoundary>;
}
function Nested() {
  const [waiting, setWaiting] = useState(true);
  useEffect(() => { const timer = setTimeout(() => setWaiting(false), 800); return () => clearTimeout(timer); }, []);
  return <LoadingGate loading={waiting}><View testID="startup-destination" style={s.root}><SignIn preview /></View></LoadingGate>;
}
const s = StyleSheet.create({ root: { flex: 1 }, retry: { position: 'absolute', top: 40, left: 24, right: 24 } });
