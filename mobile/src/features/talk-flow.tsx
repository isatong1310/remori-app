import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import type { CallApi } from '../lib/api';
import { openGrantMemory } from '../lib/open-grant';
import type { TalkDraft } from '../lib/talk-session';
import { scanTag } from '../lib/nfc';
import { KizukiTalk } from './kizuki-talk';
import { TouchRemori } from './touch-remori';

// 期限切れでは会話を外す。本人の書きかけだけを、この画面の再タッチまで保つ。
export function TalkFlow({ userId, api, home, readTag = scanTag }: { userId: string; api: CallApi; home: () => void; readTag?: typeof scanTag }) {
  const [allowed, setAllowed] = useState(false), [expired,setExpired] = useState(false);
  const hadGrant = useRef(false);
  const [draft] = useState<TalkDraft>(() => ({ input: '', ownQuestion: '', rewriting: false }));
  const blocked = useCallback(() => { if(hadGrant.current)setExpired(true); openGrantMemory.clear(); setAllowed(false); }, []);
  const readProof = useCallback(() => { const token=openGrantMemory.read(userId)?.token; if(token)hadGrant.current=true; return token; }, [userId]);
  useFocusEffect(useCallback(() => {
    const check = () => { if (!readProof()) blocked(); };
    setAllowed(!!readProof());
    const timer = setInterval(check, 500);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    return () => { clearInterval(timer); listener.remove(); setAllowed(false); };
  }, [readProof, blocked]));
  return allowed ? <KizukiTalk api={api} readProof={readProof} home={home} blocked={blocked} draft={draft}/>
    : <TouchRemori expired={expired} api={api} userId={userId} readTag={readTag} back={home} done={async () => { hadGrant.current=true; setExpired(false); setAllowed(true); }}/>;
}
