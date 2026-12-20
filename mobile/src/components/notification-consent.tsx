import { useEffect, useRef, useState } from 'react';
import { Button, Note, Pouch, Text } from './journey-ui';
import type { CallApi } from '../lib/api';
import { pushRegistration } from '../lib/push-device';
import type { PushRegistration } from '../lib/push-registration';

export function NotificationConsent({ userId, api, registration = pushRegistration }: { userId: string; api: CallApi; registration?: PushRegistration }) {
  const [show, setShow] = useState(false), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const choosing = useRef(false);
  useEffect(() => {
    let alive = true, claimed = false;
    void registration.ask(userId).then(value => {
      claimed = value;
      if (alive) setShow(value);
      else if (claimed) registration.releaseAsk(userId);
    }).catch(() => {});
    return () => { alive = false; if (claimed) registration.releaseAsk(userId); };
  }, [registration, userId]);
  async function choose(yes: boolean) {
    if (choosing.current) return;
    choosing.current = true; setBusy(true);
    try { await registration.choose(userId, yes, api); }
    catch { setFailed(true); }
    finally { setBusy(false); setShow(false); }
  }
  if (!show) return failed ? <Note>通知の準備ができなかったよ。本棚で、できたか確かめられるよ。</Note> : null;
  return <Pouch><Text>動画ができたら、知らせていい？</Text><Button busy={busy} onPress={() => void choose(true)}>いい</Button><Button secondary disabled={busy} onPress={() => void choose(false)}>今はしない</Button></Pouch>;
}
