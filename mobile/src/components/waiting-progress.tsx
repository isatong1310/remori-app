import { View } from 'react-native';
import { Text } from './journey-ui';
import { theme as t } from '../theme';

export function WaitingProgress({ ratio, label, detail }: { ratio: number | null; label: string; detail?: string }) {
  const percent = ratio === null ? null : Math.floor(Math.max(0, Math.min(1, ratio)) * 100);
  return <View testID="waiting-progress" style={{ gap: 10, paddingVertical: 12 }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
      <Text style={{ fontSize: 16, lineHeight: 26, flexShrink: 1 }}>{label}</Text>
      {percent !== null && <Text style={{ fontSize: 28, lineHeight: 38, color: t.color.action }}>{percent}%</Text>}
    </View>
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} aria-valuemin={percent === null ? undefined : 0} aria-valuemax={percent === null ? undefined : 100} aria-valuenow={percent ?? undefined} aria-valuetext={percent === null ? '進み具合を確かめているよ' : `${percent}%`} style={{ height: 6, borderRadius: 3, backgroundColor: t.color.line, overflow: 'hidden' }}>
      {percent !== null && <View style={{ width: `${percent}%`, height: '100%', backgroundColor: t.color.action }} />}
    </View>
    {!!detail && <Text style={{ fontSize: 13, lineHeight: 22, color: t.color.muted }}>{detail}</Text>}
  </View>;
}
