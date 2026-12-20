import { useEffect, useMemo, useRef, useState } from 'react';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { feedback, settleFeedbackAudio, suspendFeedback } from './feedback';

// 声で話す（10/24 社長が「1問ずつのカード＋声」を選んだ）。押すと聞きはじめ、もう一度押すと止まる（押しつづけなくてよい・読み上げでも使える）。
// 聞き取った言葉は入力欄に入るだけで、送るのは本人（まちがって聞き取ったら直せる）。
// 区切りの確定した言葉（Androidは区切りごと・iPhoneは最後）はためていき、途中の言葉だけを置きかえる（Codex 1024_01）
export function useVoiceInput(input: string, setInput: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const available = useMemo(() => { try { return ExpoSpeechRecognitionModule.isRecognitionAvailable(); } catch { return false; } }, []);
  const before = useRef(''), settled = useRef(''), alive = useRef(true), request = useRef<symbol | null>(null);
  const phase = useRef<'idle' | 'permission' | 'starting' | 'listening' | 'stopping'>('idle');
  const resumeFeedback = useRef<(() => void) | null>(null);
  function finish() {
    resumeFeedback.current?.(); resumeFeedback.current = null;
    phase.current = 'idle';
    if (alive.current) { setListening(false); setBusy(false); }
  }
  useSpeechRecognitionEvent('start', () => {
    if (!alive.current || phase.current === 'idle') { ExpoSpeechRecognitionModule.abort(); return; }
    // 開始通知より前に停止を押した場合も、そのまま聞き続けない。
    if (phase.current === 'stopping') { ExpoSpeechRecognitionModule.stop(); return; }
    if (phase.current === 'starting') { phase.current = 'listening'; setListening(true); }
  });
  useSpeechRecognitionEvent('end', () => { if (phase.current !== 'permission') finish(); });
  useSpeechRecognitionEvent('result', (event) => {
    if (!alive.current || phase.current === 'idle' || phase.current === 'permission') return;
    const heard = event.results[0]?.transcript?.trim() ?? '';
    if (!heard) return;
    if (event.isFinal) settled.current = `${settled.current}${heard}`;
    setInput(`${before.current}${settled.current}${event.isFinal ? '' : heard}`.slice(0, 1000));
  });
  useSpeechRecognitionEvent('error', (event) => {
    if (!alive.current || phase.current === 'idle' || phase.current === 'permission') return;
    setListening(false);
    // errorのあとにendが来るまでは、次の認識を重ねない。
    if (event.error !== 'aborted' && event.error !== 'no-speech') setError('うまく聞き取れなかったよ。もう一度、話してみてね。');
  });
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; request.current = null; phase.current = 'idle'; try { ExpoSpeechRecognitionModule.abort(); } catch { /* 聞いていなければ何もしない */ } resumeFeedback.current?.(); resumeFeedback.current = null; };
  }, []);
  async function start() {
    if (!alive.current || phase.current !== 'idle') return;
    feedback('listen'); resumeFeedback.current = suspendFeedback();
    const current = Symbol('voice'); request.current = current;
    phase.current = 'permission'; setBusy(true); setError(null);
    try {
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      // 許可を待っているあいだに画面を閉じたら、聞きはじめない
      if (!alive.current || request.current !== current) return;
      if (!permission.granted) { finish(); setError('マイクが使えないので、文字で書いてね。'); return; }
      await settleFeedbackAudio();
      if (!alive.current || request.current !== current) return;
      before.current = input.trim() ? `${input.trim()} ` : '';
      settled.current = '';
      phase.current = 'starting';
      ExpoSpeechRecognitionModule.start({ lang: 'ja-JP', interimResults: true, continuous: true });
    } catch { if (alive.current && request.current === current) { finish(); setError('いまは声が使えないみたい。文字で書いてね。'); } }
  }
  function stop() {
    if (phase.current === 'permission') { request.current = null; finish(); return; }
    if (phase.current === 'idle' || phase.current === 'stopping') return;
    phase.current = 'stopping';
    // stop直後の最終結果も入力欄に残し、endまで送信・再開始を待つ。
    try { ExpoSpeechRecognitionModule.stop(); }
    catch { try { ExpoSpeechRecognitionModule.abort(); } catch { /* すでに終了していれば何もしない */ } finish(); }
  }
  return { available, listening, busy, error, start, stop };
}
