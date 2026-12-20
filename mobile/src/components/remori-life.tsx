import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform, StyleSheet, View } from 'react-native';
import { touchFact, type Milestone } from '../lib/home-alive';
import type { HomeData } from '../lib/home';
import { theme as t } from '../theme';
import { Text } from './ui';
import { RemoriActor } from './remori-actor';
export { remoriPoses } from './remori-actor';

const reactions = ['happy', 'nod', 'think', 'remember', 'cherish', 'normal'] as const;
export function useLifeAnnouncement(text?: string | null) {
  useEffect(() => { if (text && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text); }, [text]);
}
export function LivingRemori({ data, milestone, visit, night = false, active = true }: { data: HomeData; milestone: Milestone | null; visit: unknown; night?: boolean; active?: boolean }) {
  const [reaction, setReaction] = useState<number | null>(null), [words, setWords] = useState<string | null>(null);
  const serial = useRef(0), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') { clearTimeout(timer.current); timer.current = undefined; setReaction(null); }
    });
    return () => { clearTimeout(timer.current); listener.remove(); };
  }, []);
  useLifeAnnouncement(words);
  const hasTalk = data.kizuki?.talk.state === 'ready' || data.kizuki?.talk.state === 'active';
  const pose = reaction !== null ? reactions[reaction % reactions.length] : milestone?.kind === 'book' ? 'completedBook' : milestone ? 'happy' : hasTalk ? 'wantsToTalk' : night ? 'night' : 'welcome';
  return <View style={{ alignItems: 'center', gap: 4 }}>
    <RemoriActor testID="living-remori" pose={pose} width={160} height={160} active={active} trigger={visit} gesture={milestone ? 'hop' : 'nod'} accessibilityHint="しぐさと、思い出のひとことが変わります" onTouch={() => {
      if (timer.current) return;
      const next = serial.current++; setReaction(next); setWords(touchFact(data, next));
      timer.current = setTimeout(() => { setReaction(null); timer.current = undefined; }, 1000);
    }}/>
    {!!words && <Text testID="remori-touch-fact" accessibilityLiveRegion="polite" style={s.words}>{words}</Text>}
  </View>;
}
export function ThinkingRemori() {
  return <RemoriActor testID="thinking-remori" pose="think" width={94} gesture="think" priority={10} decorative />;
}
const s = StyleSheet.create({
  words: { textAlign: 'center', color: t.color.ink, lineHeight: 24 },
});
