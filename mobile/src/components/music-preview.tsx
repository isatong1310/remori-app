import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Pressable } from './feedback-pressable';
import { ErrorLine, Text } from './journey-ui';
import { settleFeedbackAudio, suspendFeedback } from '../lib/feedback';
import { theme as t } from '../theme';

// video/public/sounds の自作曲（CC0）から8〜16秒を抜粋し、音量を55%にして前後をフェード。
// 権利は video/public/sounds/memory-{thread,moods}.LICENSE.txt、
// 生成コードは video/make-{thread,mood}-music.mjs。第三者の音源は含めない。
const sources = {
  warm: require('../../assets/sounds/music/warm.wav'),
  bright: require('../../assets/sounds/music/bright.wav'),
  calm: require('../../assets/sounds/music/calm.wav'),
};
export type PreviewMusic = keyof typeof sources;

export function MusicPreview({ music, label, disabled }: { music: PreviewMusic; label: string; disabled: boolean }) {
  const [attempt, setAttempt] = useState(0);
  // 曲を替えたら前のplayerを解放する。次の曲を勝手に鳴らさない。
  return <Sample key={`${music}:${attempt}`} music={music} label={label} disabled={disabled} retry={() => setAttempt(value => value + 1)} />;
}

function Sample({ music, label, disabled, retry }: { music: PreviewMusic; label: string; disabled: boolean; retry: () => void }) {
  const player = useAudioPlayer(sources[music]), status = useAudioPlayerStatus(player);
  const [starting, setStarting] = useState(false), [error, setError] = useState('');
  const revision = useRef(0), resume = useRef<(() => void) | null>(null), alive = useRef(true);
  const release = useCallback(() => { resume.current?.(); resume.current = null; }, []);
  const stop = useCallback(() => { revision.current++; try { player.pause(); } catch { /* 解放後は止まっている */ } release(); }, [player, release]);
  useFocusEffect(useCallback(() => () => stop(), [stop]));
  useEffect(() => {
    alive.current = true;
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') stop(); });
    return () => { alive.current = false; subscription.remove(); stop(); };
  }, [stop]);
  useEffect(() => { if (status.didJustFinish || status.error) release(); }, [status.didJustFinish, status.error, release]);
  useEffect(() => { if (disabled) stop(); }, [disabled, stop]);
  async function listen() {
    if (status.playing) { stop(); return; }
    if (starting || disabled || !status.isLoaded) return;
    const current = ++revision.current;
    setStarting(true); setError(''); resume.current ??= suspendFeedback();
    try {
      await settleFeedbackAudio();
      if (current !== revision.current) return;
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false, shouldPlayInBackground: false, interruptionMode: 'doNotMix' });
      if (current !== revision.current) return;
      await player.seekTo(0);
      if (current === revision.current) player.play();
    } catch {
      if (alive.current && current === revision.current) setError('いまは音楽を聴けなかったよ。もう一度、試してみよう。');
      release();
    } finally { if (alive.current) setStarting(false); }
  }
  const failed = !!status.error || !!error;
  const text = failed ? '音楽を読み直す' : starting || !status.isLoaded ? '音楽を準備しているよ' : status.playing ? '試聴を止める' : `${label}を聴く（8秒）`;
  return <View style={{ gap: 8 }}>
    <Pressable sound={false} accessibilityRole="button" accessibilityLabel={text} accessibilityState={{ disabled: disabled || (!failed && (starting || !status.isLoaded)), busy: starting }} disabled={disabled || (!failed && (starting || !status.isLoaded))} onPress={failed ? retry : () => void listen()} style={{ minHeight: 48, padding: 12, borderWidth: 1, borderColor: t.color.line, borderRadius: 12, backgroundColor: t.color.background, justifyContent: 'center' }}>
      <Text style={{ textAlign: 'center', color: t.color.ink, fontSize: 14, lineHeight: 23 }}>{text}</Text>
    </Pressable>
    {failed && <ErrorLine>{error || '音楽を読み込めなかったよ。もう一度、試してみよう。'}</ErrorLine>}
  </View>;
}
