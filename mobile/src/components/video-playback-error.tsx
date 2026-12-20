import { ScrollView, StyleSheet } from 'react-native';
import { Button, Text } from './journey-ui';
import { usePageAction } from '../lib/use-action';
import { theme as t } from '../theme';

// 再生の失敗は動画づくりの失敗ではない。保存済みの動画を、その場で読み直す。
export function VideoPlaybackError({ retry }: { retry: () => Promise<void> | void }) {
  const action = usePageAction();
  return <ScrollView style={[StyleSheet.absoluteFill, { backgroundColor: t.color.surface }]} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 16, gap: 16 }}>
    <Text accessibilityRole="alert" style={{ fontSize: 14, lineHeight: 24 }}>動画を読み込めなかったよ。つながりを確かめて、もう一度開いてみよう。</Text>
    <Button secondary busy={action.busy} onPress={() => void action.run(async () => { await retry(); })}>動画を読み直す</Button>
    {action.error && <Text accessibilityRole="alert" style={{ fontSize: 14, lineHeight: 24, color: t.color.action }}>{action.error}</Text>}
  </ScrollView>;
}
