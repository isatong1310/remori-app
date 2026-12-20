import { HomeReview, HOME_SCREENS } from '../features/home-review';
import { TalkNightReview } from '../features/talk-night-review';
import { ReflectMainReview } from '../features/reflect-main-review';
import { HomeRemoriReview } from '../features/home-remori-review';
import { InnerDeepReview } from '../features/inner-deep-review';
import { KizukiFinalReview } from '../features/kizuki-final-review';
import { RemoriOnlyReview } from '../features/remori-only-review';
import { SelfTestReview } from '../features/self-test-review';
import { BookSummaryReview } from '../features/book-summary-review';
import { HypothesisReview } from '../features/hypothesis-review';
import { RemoriOnlyRuntimeReview } from '../features/remori-only-runtime-review';
import { MotionReview } from '../features/motion-review';
import { StartupReview } from '../features/startup-review';
import { RelinkReview, RELINK_SCREENS } from '../features/relink-review';
import { useEffect, useState } from 'react';
import { ownerEmailMemory } from '../lib/intro-memory';
import { Platform, View } from 'react-native';
import { ReviewTextScale } from '../lib/text-layout';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { AccountReview, ACCOUNT_SCREENS } from '../features/account-review';
import { RevisitReview, REVISIT_SCREENS } from '../features/revisit-review';
import { VideoReview, VIDEO_SCREENS } from '../features/video-review';
import { TalkReview, TALK_SCREENS } from '../features/talk-review';
import { SignIn } from '../features/sign-in';
import { LoginReview } from '../features/login-review';
import { AccessView, ConfirmView, HomeEntry, RegisteredView, ScanView } from '../features/registration-views';
import { JourneyReview, journeyScreens } from '../features/journey-review';
import { networkMessage } from '../lib/api';
import { KizukiReview } from '../features/kizuki-review';
import { NameChangesReview } from '../features/name-changes-review';
import { AliveHomeReview } from '../features/alive-home-review';
import { UxReview } from '../features/ux-review';
import { ReturnReview } from '../features/return-review';
import { FinalCheckReview } from '../features/final-check-review';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

// 開発中のWebだけの画面見本。認証・NFC・API・しるしの発行には接続しない。
export default function Review() {
  const { screen = 'hello', textScale = '1', safeTop, safeBottom, night } = useLocalSearchParams<{ screen?: string; textScale?: string; safeTop?: string; safeBottom?: string; night?: string }>();
  if (!__DEV__ || Platform.OS !== 'web') return <Redirect href="/" />;
  const initial = night ? `night-${night}` : screen;
  const content = <ReviewTextScale.Provider value={Math.max(1, Math.min(3.2, Number(textScale) || 1))}><Examples key={initial} initial={initial} /></ReviewTextScale.Provider>;
  // 端末上部・下部の安全領域を、Webの見本で再現する（実機の判定には使わない）。
  return safeTop !== undefined ? <SafeAreaInsetsContext.Provider value={{ top: Math.max(0, Math.min(100, Number(safeTop) || 0)), bottom: Math.max(0, Math.min(100, Number(safeBottom) || 0)), left: 0, right: 0 }}>{content}</SafeAreaInsetsContext.Provider> : content;
}
function Examples({ initial }: { initial: string }) {
  const [screen, setScreen] = useState(initial);
  if (screen.startsWith('reflect-main-')) return <ReflectMainReview mode={screen.slice('reflect-main-'.length)}/>;
  if (screen.startsWith('night-')) return <TalkNightReview mode={screen.slice('night-'.length)}/>;
  if (screen.startsWith('inner-deep-')) return <InnerDeepReview mode={screen.slice('inner-deep-'.length)}/>;
  if (screen.startsWith('inner-final-')) return <KizukiFinalReview mode={screen.slice('inner-final-'.length)}/>;
  if (screen.startsWith('home-remori-')) return <HomeRemoriReview mode={screen.slice('home-remori-'.length)} />;
  if (screen === 'other-remori-known') return <KnownOwnerReview />;
  if (screen.startsWith('hypothesis-')) return <HypothesisReview mode={screen.slice('hypothesis-'.length)}/>;
  if (screen.startsWith('book-summary-')) return <BookSummaryReview mode={screen.slice('book-summary-'.length)} />;
  if (screen.startsWith('expiry-')) return <SelfTestReview mode={screen.replace('expiry-', '')} />;
  if (screen === 'single-new') return <RemoriOnlyRuntimeReview fresh />;
  if (screen === 'single-runtime') return <RemoriOnlyRuntimeReview />;
  if (screen.startsWith('single-')) return <RemoriOnlyReview mode={screen.replace('single-', '')} />;
  if (screen.startsWith('login-')) return <LoginReview key={screen} scenario={screen} />;
  if (screen.startsWith('final-')) return <FinalCheckReview mode={screen.replace('final-', '')} />;
  if (screen.startsWith('return-')) return <ReturnReview mode={screen.replace('return-', '')} />;
  if (screen.startsWith('ux-')) return <UxReview mode={screen.replace('ux-', '')} />;
  if (screen.startsWith('alive-home-')) return <AliveHomeReview mode={screen.replace('alive-home-', '')}/>;
  if (screen.startsWith('name-changes-')) return <NameChangesReview initial={screen}/>;
  if (screen.startsWith('kizuki-')) return <KizukiReview initial={screen}/>;
  if (screen.startsWith('startup-')) return <View testID="startup-review" style={{ flex: 1 }}><StartupReview screen={screen} /></View>;
  if (screen.startsWith('motion-')) return <MotionReview screen={screen} />;
  if (RELINK_SCREENS.includes(screen)) return <RelinkReview initial={screen} />;
  if (HOME_SCREENS.includes(screen)) return <HomeReview screen={screen} />;
  if (ACCOUNT_SCREENS.includes(screen)) return <AccountReview initial={screen} />;
  if (REVISIT_SCREENS.includes(screen)) return <RevisitReview initial={screen} />;
  if (VIDEO_SCREENS.includes(screen)) return <VideoReview initial={screen} />;
  if (TALK_SCREENS.includes(screen)) return <TalkReview initial={screen} />;
  if (journeyScreens.includes(screen)) return <JourneyReview initial={screen} />;
  const home = () => setScreen('home-locked');
  const scan = () => setScreen('scan');
  const signOut = () => setScreen('email');
  if (screen === 'hello' || screen === 'email' || screen === 'code' || screen === 'password' || screen === 'setup' || screen === 'recover') return <SignIn key={screen} initialStep={screen} preview />;
  if (screen === 'scan') return <ScanView cancel={home} />;
  if (screen === 'scan-ios' || screen === 'scan-android') return <ScanView cancel={home} platform={screen === 'scan-android' ? 'android' : 'ios'} />;
  if (screen === 'book-confirm' || screen === 'remori-confirm') return <ConfirmView target={{ kind: screen === 'book-confirm' ? 'page' : 'remori', id: 'preview-only' }} email="you@example.com" confirm={() => setScreen(screen === 'book-confirm' ? 'book-registered' : 'home-open')} back={home} />;
  if (screen === 'book-registered') return <RegisteredView home={home} />;
  if (screen.startsWith('other-') || screen.startsWith('missing-')) return <AccessView kind={screen.startsWith('other-') ? 'other-owner' : 'missing'} subject={screen.endsWith('remori') ? 'remori' : 'page'} back={home} signOut={signOut} />;
  if (screen === 'home-open' || screen === 'home-unavailable') return <HomeReview screen={screen === 'home-open' ? 'home-design' : 'home-error'} />;
  return <HomeEntry scan={scan} signOut={signOut} account={() => setScreen('account-menu')} error={screen === 'invalid' ? 'REMORIの本か、REMORIの底にタッチしてね。' : screen === 'offline' ? networkMessage : null} />;
}
function KnownOwnerReview() {
  const [ready, setReady] = useState(false);
  useEffect(() => { void ownerEmailMemory.remember('before@example.com').then(() => setReady(true)); }, []);
  return ready ? <AccessView kind="other-owner" subject="remori" email="now@example.com" back={() => {}} signOut={() => {}} /> : null;
}
