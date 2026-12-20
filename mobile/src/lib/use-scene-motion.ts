import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useReducedMotion } from './use-reduced-motion';

// REMORI・本・待ち姿で同じ持ち番を使い、画面全体で動く主役を一つにする。
const actors = new Map<symbol, number>();
const listeners = new Set<() => void>();
let owner: symbol | undefined;
function notify() {
  owner = [...actors].sort((a, b) => a[1] - b[1]).at(-1)?.[0];
  listeners.forEach(listener => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function useSceneMotion(enabled = true, priority = 0) {
  const reduced = useReducedMotion();
  const [id] = useState(() => Symbol('scene'));
  const [focused, setFocused] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState == null || AppState.currentState === 'active');
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!enabled || reduced || !focused || !foreground) return;
    actors.set(id, priority); notify();
    return () => { actors.delete(id); notify(); };
  }, [enabled, reduced, focused, foreground, id, priority]);
  return useSyncExternalStore(subscribe, () => owner === id, () => false) && enabled && !reduced && focused && foreground;
}
