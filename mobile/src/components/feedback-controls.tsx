import { View } from 'react-native';
import { Pressable } from './feedback-pressable';
import { Text } from './ui';
import { useFeedbackAccessibility, useFeedbackSetting } from '../lib/feedback';
import { useTextLayout } from '../lib/text-layout';
import { theme as t } from '../theme';

export function FeedbackControls() {
  const [settings, set] = useFeedbackSetting();
  const accessibility = useFeedbackAccessibility();
  const { largeText } = useTextLayout();
  return <View testID="feedback-controls" style={{ gap: 8 }}>
    <Text accessibilityRole="header" style={{ fontSize: 18 }}>音と振動</Text>
    {([{ key: 'sound', label: '音' }, { key: 'haptics', label: '振動' }] as const).map(({ key, label }) => <Pressable key={key} sound={false} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: settings[key] }} onPress={() => void set(key, !settings[key])}
      style={{ minHeight: 56, flexDirection: largeText ? 'column' : 'row', alignItems: largeText ? 'stretch' : 'center', justifyContent: 'space-between', gap: 12, padding: 14, borderWidth: 1, borderColor: t.color.line, borderRadius: 12, backgroundColor: '#fffefc' }}>
      <Text style={!largeText && { flex: 1 }}>{label}</Text><View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12}}><Text style={{ color: t.color.muted }}>{settings[key] ? 'オン' : 'オフ'}</Text>
      <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 46, height: 28, borderRadius: 14, padding: 3, backgroundColor: settings[key] ? t.color.action : t.color.disabled, alignItems: settings[key] ? 'flex-end' : 'flex-start' }}><View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' }} /></View>
      </View>
    </Pressable>)}
    <Text style={{ fontSize: 13, lineHeight: 22, color: t.color.muted }}>操作の音と振動を、それぞれ選べるよ。動画の音量は変わらないよ。</Text>
    {(accessibility.reader || accessibility.reduced) && <Text style={{fontSize:13,lineHeight:22,color:t.color.muted}}>{accessibility.reader ? 'スマホの読み上げがオンなので、操作音は止めているよ。' : 'スマホの「動きを減らす」設定に合わせて、操作音は止めているよ。'}</Text>}
  </View>;
}
