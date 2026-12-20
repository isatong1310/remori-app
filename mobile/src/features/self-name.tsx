import { useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { ScrollView, TextInput } from 'react-native';
import { Button, ErrorLine, FormCard, Heading, Hero, Note, Screen, TextButton } from '../components/journey-ui';
import type { CallApi } from '../lib/api';
import { saveSelfName, validSelfName, type SelfNamePrompts } from '../lib/self-name';
import { selfNamePrompts } from '../lib/self-name-prompts';
import { usePageAction } from '../lib/use-action';
import { theme as t } from '../theme';
import { useTextLayout } from '../lib/text-layout';
import { LoadingScreen } from '../components/loading';

export function SelfName({ api, done, later, back, account = false }: { api: CallApi; done: (name: string) => Promise<void>; later?: () => void; back?: () => void; account?: boolean }) {
  const [name, setName] = useState('');
  const action = usePageAction();
  const scrollRef=useRef<ScrollView>(null);
  const {height,largeText}=useTextLayout();
  const submit = () => {
    if (!validSelfName(name)) return;
    void action.run(async () => { await saveSelfName(api, name); await done(name.trim()); });
  };
  return <Screen title={account ? 'アカウント' : 'REMORI'} showBook={false} blockBack={action.busy || !(back || later)} onBack={back ?? later} scrollRef={scrollRef} onContentSizeChange={()=>{if(action.error)scrollRef.current?.scrollToEnd({animated:false});}}
    footer={<><Button disabled={!validSelfName(name)} busy={action.busy} onPress={submit}>これで呼んでね</Button><Note>あとから変えられます</Note>{later && <TextButton disabled={action.busy} onPress={later}>あとで</TextButton>}</>}>
    <Heading centered>きみの名前を教えて</Heading><Hero mood="asksName" size={height<740||largeText?'tiny':undefined}/>
    <FormCard><TextInput accessibilityLabel="きみの名前を教えて" value={name} onChangeText={setName} editable={!action.busy} autoCorrect={false} autoComplete="nickname" returnKeyType="done" onSubmitEditing={submit}
      style={{ minHeight:56, borderWidth:1.5, borderColor:t.color.input, borderRadius:12, padding:14, fontSize:18, fontFamily:t.font.ja, color:t.color.ink, backgroundColor:'#fff' }}/><ErrorLine>{action.error}</ErrorLine></FormCard>
  </Screen>;
}

export function SelfNameGate({ api, userId, remoriName, selfName, saved, children, prompts = selfNamePrompts }: PropsWithChildren<{ api: CallApi; userId: string; remoriName: string | null; selfName: string | null | undefined; saved: (name: string) => void; prompts?: SelfNamePrompts }>) {
  const [decision, setDecision] = useState<{userId:string;remoriName:string|null;selfName:string|null|undefined;show:boolean}|null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void prompts.claim(userId, remoriName === null ? undefined : selfName, controller.signal).then(show => { if (!controller.signal.aborted) setDecision({userId,remoriName,selfName,show}); }).catch(() => {
      // 端末に表示済みを記録できないときはホームを妨げない。アカウントからも設定できる。
      if (!controller.signal.aborted) setDecision({userId,remoriName,selfName,show:false});
    });
    return () => controller.abort();
  }, [prompts, remoriName, selfName, userId]);
  // 案内の判定前にホームを一瞬描いて、あいさつ・節目の履歴を消費しない。
  if (!decision || decision.userId!==userId || decision.remoriName!==remoriName || decision.selfName!==selfName) return <LoadingScreen shape="home"/>;
  if (decision.show) return <SelfName api={api} later={() => setDecision({...decision,show:false})} done={async name => { saved(name); setDecision({...decision,show:false}); }}/>;
  return children;
}
