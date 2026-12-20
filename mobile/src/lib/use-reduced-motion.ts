import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';
// ボタンごとにOSへ問い合わせず、全画面でひとつの設定を共有する。
let reduced = true;
const listeners = new Set<() => void>();
let subscription: ReturnType<typeof AccessibilityInfo.addEventListener> | undefined;
let revision = 0;
function update(value: boolean) {
  revision++;
  if (reduced === value) return;
  reduced = value; listeners.forEach(listener => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!subscription) {
    const initial = revision;
    subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (revision === initial) update(value); }).catch(() => { /* 読めないときは動かさない。 */ });
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { subscription?.remove(); subscription = undefined; revision++; }
  };
}
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, () => reduced, () => true);
}
