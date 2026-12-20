import { useState } from 'react';
import { Button, ErrorLine, Heading, Note, Screen, Text } from '../components/journey-ui';
import { BeforeTripCard } from './before-trip-card';
import type { BeforeAnswers } from '../lib/before-trip';
import { usePageAction } from '../lib/use-action';

export function BaselineIntro({ save, next }: { save: (answers: BeforeAnswers) => Promise<void>; next: () => Promise<void> }) {
  const [form, setForm] = useState(false), [saving, setSaving] = useState(false);
  const action = usePageAction();
  return <Screen title="はじめる前のきみ" showBook={false} blockBack={saving || action.busy} footer={<Button secondary disabled={saving} busy={action.busy} onPress={() => void action.run(next)}>答えずに、話しはじめる</Button>}>
    {!form && <><Heading>最初に、4つだけ。</Heading>
    <Text>今のきみについて、4つだけ。思い出を結んだあと、そこで見えたきみとくらべるよ。</Text>
    <Note>答えなくても、振り返りを始められるよ。</Note></>}
    {form ? <BeforeTripCard before={null} save={async answers => { setSaving(true); try { await save(answers); await next(); return true; } finally { setSaving(false); } }} /> : <Button onPress={() => setForm(true)}>4つに答える</Button>}
    <ErrorLine>{action.error}</ErrorLine>
  </Screen>;
}
