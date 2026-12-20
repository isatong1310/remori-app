import { useEffect, useRef, useState } from 'react';
import { Button, ErrorLine, Heading, Hero, Note, Screen, Text } from '../components/journey-ui';
import { ApiError, type CallApi } from '../lib/api';
import { openGrantMemory, type OpenGrant } from '../lib/open-grant';
import { scanTag } from '../lib/nfc';

// 写真の選択は保ったまま、話す直前に本体を読む。未登録の本体はホームの所有確認からつなぐ。
export function TouchRemori({ api, userId, done, back, expired = false, readTag = scanTag }: { api: CallApi; userId: string; done: () => Promise<void>; back: () => void; expired?: boolean; readTag?: typeof scanTag }) {
  const action = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  useEffect(() => () => action.current?.abort(), []);
  async function touch() {
    if (action.current) return;
    const controller = new AbortController(); action.current = controller; setBusy(true); setError(null);
    try {
      const target = await readTag(controller.signal);
      if (!target || controller.signal.aborted) return;
      if (target.kind !== 'remori') throw new Error('REMORIの底に、スマホをかざしてね。');
      const grant = await api<OpenGrant>(`/api/r/${target.id}/open`, { method: 'POST', body: {}, signal: controller.signal });
      if (controller.signal.aborted) return;
      openGrantMemory.accept(grant, userId);
      await done();
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof ApiError && failure.code === 'UNLINKED' ? 'このREMORIはまだつながっていないよ。ホームから、きみのREMORIをつないでね。' : failure instanceof Error ? failure.message : 'もう一度、ためしてね。');
    } finally { if (action.current === controller) { action.current = null; setBusy(false); } }
  }
  return <Screen title="REMORIと、振り返る" showBook={false} onBack={back} footer={<><Button busy={busy} onPress={() => void touch()}>REMORIの底を読み取る</Button><Note>さわってから30分、思い出を開けるよ。</Note></>}>
    <Heading>{expired ? '30分がたったよ。' : 'ぼくの底に、タッチしてね。'}</Heading>
    {expired && <><Text>続きから話すには、もう一度REMORIの底にさわってね。</Text><Note>書きかけは、この画面に残っているよ。</Note></>}
    <Hero mood="normal" gesture="bow" size="small" />
    {!expired && <Text>スマホをREMORIの底にかざしてね。ここから、この思い出の話をしよう。</Text>}<ErrorLine>{error}</ErrorLine>
  </Screen>;
}
