import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { Button, ErrorLine, Text, TextButton } from '../components/talk-ui';
import { talkColor as c, useTalkNight } from '../components/talk-night';
import { type CallApi } from '../lib/api';
import { deleteTrip } from '../lib/delete-trip';
import { createMediaDevice } from '../lib/media-device';
import { homeCache } from '../lib/home-cache';
import { usePageAction } from '../lib/use-action';
import { theme as t } from '../theme';

export function DeleteTrip({ api, reference, userId, title, done, disabled = false }: {
  api: CallApi; reference: string; userId: string; title: string; done: () => void | Promise<void>; disabled?: boolean;
}) {
  const [confirm, setConfirm] = useState(false), action = usePageAction();
  const night = useTalkNight();
  return <>
    <TextButton disabled={disabled || action.busy} onPress={() => setConfirm(true)}>この思い出を消す</TextButton>
    <Modal visible={confirm} transparent animationType="fade" onRequestClose={() => { if (!action.busy) setConfirm(false); }}>
      <View style={s.shade}><ScrollView accessibilityViewIsModal style={[s.card, !!night && { backgroundColor: c.surface }]} contentContainerStyle={{ padding: 24, gap: 20 }}>
        <Text accessibilityRole="header" style={{ fontSize: 20, lineHeight: 30 }}>「{title}」を、写真・動画・話したことと一緒に消してもいい？</Text>
        <Button secondary disabled={action.busy} onPress={() => setConfirm(false)}>やめる</Button>
        <Button disabled={disabled} busy={action.busy} onPress={() => { if (disabled) return; void action.run(async () => {
          await deleteTrip(api, reference, createMediaDevice(userId, reference));
          homeCache.clear(); setConfirm(false); await done();
        }); }}>{action.busy ? '思い出を消しているよ…' : 'この思い出を消す'}</Button>
        <ErrorLine>{action.error}</ErrorLine>
      </ScrollView></View>
    </Modal>
  </>;
}
const s = StyleSheet.create({ shade: { flex: 1, backgroundColor: '#00000066', justifyContent: 'center', padding: 24 }, card: { flexGrow: 0, width: '100%', maxWidth: 400, maxHeight: '90%', alignSelf: 'center', backgroundColor: t.color.background, borderRadius: 20 } });
