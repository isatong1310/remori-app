import { useEffect, useRef, useSyncExternalStore } from 'react';
import { AccessibilityInfo, AppState, Platform } from 'react-native';
import { createAudioPlayer, preload, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { FeedbackSettings, type FeedbackName, type Haptic } from './feedback-settings';
import { FeedbackEngine, type SoundName } from './feedback-engine';
import { feedbackStorage } from './feedback-storage';
export type { FeedbackName } from './feedback-settings';
let accessibility = { reader: false, reduced: false };
const accessibilityListeners = new Set<() => void>();
const readAccessibility = () => accessibility;
const subscribeAccessibility = (listener: () => void) => { accessibilityListeners.add(listener); return () => { accessibilityListeners.delete(listener); }; };
export const useFeedbackAccessibility = () => useSyncExternalStore(subscribeAccessibility, readAccessibility, readAccessibility);
const sources: Record<SoundName, [number, number]> = {
  page: [require('../../assets/sounds/page.wav'), require('../../assets/sounds/page-alt.wav')],
  scan: [require('../../assets/sounds/scan.wav'), require('../../assets/sounds/scan-alt.wav')],
  bind: [require('../../assets/sounds/bind.wav'), require('../../assets/sounds/bind-alt.wav')],
  touch: [require('../../assets/sounds/touch.wav'), require('../../assets/sounds/touch-alt.wav')],
  insight: [require('../../assets/sounds/insight.wav'), require('../../assets/sounds/insight-alt.wav')],
  send: [require('../../assets/sounds/send.wav'), require('../../assets/sounds/send-alt.wav')],
  reply: [require('../../assets/sounds/reply.wav'), require('../../assets/sounds/reply-alt.wav')],
  select: [require('../../assets/sounds/select.wav'), require('../../assets/sounds/select-alt.wav')],
  lift: [require('../../assets/sounds/lift.wav'), require('../../assets/sounds/lift-alt.wav')],
  place: [require('../../assets/sounds/place.wav'), require('../../assets/sounds/place-alt.wav')],
  uploaded: [require('../../assets/sounds/uploaded.wav'), require('../../assets/sounds/uploaded-alt.wav')],
  videoReady: [require('../../assets/sounds/videoReady.wav'), require('../../assets/sounds/videoReady-alt.wav')],
};
const players = new Map<SoundName, AudioPlayer[]>();
const nextTake = new Map<SoundName, number>();
const media = new Set<symbol>();
let lifetime = 0, active = false, initialized: Promise<void> | undefined, configured = false;
let audioWork = Promise.resolve();
function configureAudio() {
  configured = false;
  audioWork = audioWork.then(async () => {
    if (media.size || !active) return;
    // 音声認識・動画が共有セッションを変えた後も、SEは消音スイッチに従う。
    await setAudioModeAsync({ playsInSilentMode: false, allowsRecording: false, shouldPlayInBackground: false, interruptionMode: 'mixWithOthers' });
    configured = true;
  }).catch(() => { configured = false; });
  return audioWork;
}
async function haptic(kind: Haptic) {
  if (Platform.OS === 'android') {
    const effects = { light: Haptics.AndroidHaptics.Virtual_Key, soft: Haptics.AndroidHaptics.Segment_Tick, selection: Haptics.AndroidHaptics.Segment_Frequent_Tick, success: Haptics.AndroidHaptics.Confirm, warning: Haptics.AndroidHaptics.Reject };
    await Haptics.performAndroidHapticsAsync(effects[kind]);
  } else if (Platform.OS === 'ios') {
    if (kind === 'selection') await Haptics.selectionAsync();
    else if (kind === 'success' || kind === 'warning') await Haptics.notificationAsync(kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
    else await Haptics.impactAsync(kind === 'soft' ? Haptics.ImpactFeedbackStyle.Soft : Haptics.ImpactFeedbackStyle.Light);
  }
}
export const feedbackSettings = new FeedbackSettings(feedbackStorage, () => engine.stop());
const engine = new FeedbackEngine(feedbackSettings, {
  stop: () => players.forEach(takes => takes.forEach(player => { try { player.pause(); } catch { /* 解放済み */ } })),
  play: async (name, current) => {
    const take = nextTake.get(name) ?? 0, player = players.get(name)?.[take];
    if (!configured || !player?.isLoaded || !current()) return;
    await player.seekTo(0);
    if (!configured || !current()) return;
    player.play();
    // 別テイクを交互に使う。読込待ちや中断では進めず、同じ音へ戻らない。
    nextTake.set(name, 1 - take);
  }, haptic,
});
const preloaded = Object.values(sources).flat().map(source => Promise.resolve(preload(source)).catch(() => undefined));
export function initializeFeedback() {
  const current = lifetime;
  return initialized ??= Promise.all([feedbackSettings.load(), ...preloaded, configureAudio()]).then(() => {
    if (current !== lifetime) return;
    for (const [name, takes] of Object.entries(sources)) players.set(name as SoundName, takes.map(source => createAudioPlayer(source)));
  }).catch(() => { /* 音が使えなくても操作は続けられる。 */ });
}
export const feedback = (name: FeedbackName, _primary = false) => engine.emit(name);

// 音声の許可待ちから停止完了まで／動画の再生中。重なった利用は個別に解除する。
export function suspendFeedback() {
  const key = Symbol('media'), resume = engine.suspend(); media.add(key); configured = false;
  return () => {
    if (!media.delete(key)) return;
    if (media.size) resume();
    else void configureAudio().finally(resume);
  };
}
// 音声認識を始める前に、以前のSEのセッション変更だけが済むのを待つ。
export const settleFeedbackAudio = () => audioWork;

export function useFeedbackLifecycle() {
  useEffect(() => {
    // Webの判定は常にtrueを返すため、OSの読み上げ検出はiOS/Androidで行う。
    let reader = Platform.OS !== 'web', reduced = true, readerRevision = 0, motionRevision = 0, live = true;
    active = AppState.currentState === 'active' || AppState.currentState === null; engine.setActive(active);
    void initializeFeedback();
    const update = () => {
      engine.setAccessibility(reader, reduced);
      accessibility = { reader, reduced };
      accessibilityListeners.forEach(listener => listener());
    };
    const readerChange = AccessibilityInfo.addEventListener('screenReaderChanged', value => { readerRevision++; reader = value; update(); });
    const motionChange = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { motionRevision++; reduced = value; update(); });
    if (Platform.OS !== 'web') void AccessibilityInfo.isScreenReaderEnabled().then(value => { if (live && !readerRevision) { reader = value; update(); } }).catch(() => undefined);
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (live && !motionRevision) { reduced = value; update(); } }).catch(() => undefined);
    const subscription = AppState.addEventListener('change', state => { active = state === 'active'; engine.setActive(active); if (active) void configureAudio(); });
    return () => { live = false; readerChange.remove(); motionChange.remove(); subscription.remove(); lifetime++; active = false; engine.setActive(false); players.forEach(takes => takes.forEach(player => player.remove())); players.clear(); nextTake.clear(); initialized = undefined; };
  }, []);
}
export function useFeedbackSetting() {
  return [useSyncExternalStore(feedbackSettings.subscribe, feedbackSettings.getSnapshot, feedbackSettings.getSnapshot), feedbackSettings.set] as const;
}
export function useFeedbackEvent(name: FeedbackName, event: unknown) {
  useEffect(() => { if (event) feedback(name); }, [name, event]);
}
// 初回の表示・過去の結果の再表示では鳴らさず、表示中に届いた新しい結果だけ。
export function useNewInsightFeedback(id: string | null | undefined) {
  const previous = useRef(id);
  useEffect(() => { if (previous.current !== undefined && id && id !== previous.current) feedback('insight'); previous.current = id; }, [id]);
}
