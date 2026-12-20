import { useFeedbackLifecycle } from '../lib/feedback';
import { Stack, useRootNavigationState } from 'expo-router';
import { useFonts } from 'expo-font';
import { ZenMaruGothic_700Bold } from '@expo-google-fonts/zen-maru-gothic/700Bold';
import { Nunito_800ExtraBold } from '@expo-google-fonts/nunito/800ExtraBold';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '../lib/auth';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { StartupBoundary } from '../components/startup-screen';
import { PushLifecycle } from '../components/push-lifecycle';

void SplashScreen.preventAutoHideAsync().catch(() => { /* Web・開発環境では表示済みの場合がある。 */ });
SplashScreen.setOptions({ fade: false });
const hideSplash = () => { void SplashScreen.hideAsync().catch(() => { /* すでに閉じた場合はそのまま進む。 */ }); };
export default function Layout() {
  useFeedbackLifecycle();
  const reduced = useReducedMotion();
  const [loaded, error] = useFonts({ ZenMaruGothic_700Bold, Nunito_800ExtraBold });
  const navigation = useRootNavigationState();
  const ready = loaded || !!error;
  return <SafeAreaProvider><AuthProvider><StatusBar style="dark" /><StartupBoundary ready={ready && !!navigation?.key} onFirstFrame={hideSplash}>
    {ready && <Stack screenOptions={{ headerShown: false, animation: reduced ? 'none' : 'fade' }} />}
  </StartupBoundary><PushLifecycle /></AuthProvider></SafeAreaProvider>;
}
