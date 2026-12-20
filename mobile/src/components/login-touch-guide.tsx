import { View } from 'react-native';
import { Image } from 'expo-image';
import { Note, Text } from './ui';

// 本体の絵はアプリの基準画像。赤い輪で底を示し、スマホのどこを近づけるかを添える。
export function LoginTouchGuide({ platform }: { platform: 'ios' | 'android' }) {
  return <View style={{ gap: 12 }}>
    <View accessible accessibilityRole="image" accessibilityLabel="スマホをREMORIの底に近づける図。赤い輪がREMORIの底です。" style={{ width: 280, height: 230, alignSelf: 'center' }}>
      <Image source={require('../../assets/remori/normal.webp')} contentFit="contain" style={{ position: 'absolute', width: 180, height: 170, top: 0, right: 4 }} />
      <View style={{ position: 'absolute', width: 72, height: 18, borderRadius: 36, borderWidth: 2, borderColor: '#B32728', right: 58, top: 151 }} />
      <Text style={{ position: 'absolute', right: 10, top: 164, color: '#B32728', fontSize: 14 }}>底</Text>
      <View style={{ position: 'absolute', width: 66, height: 107, borderRadius: 12, borderWidth: 3, borderColor: '#6B5549', backgroundColor: '#F4EFE8', left: 24, top: 102, transform: [{ rotate: '-22deg' }] }}>
        <View style={{ width: 22, height: 4, borderRadius: 2, backgroundColor: '#6B5549', alignSelf: 'center', marginTop: 7 }} />
        <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: '#B32728', alignSelf: 'center', marginTop: platform === 'ios' ? 8 : 23 }} />
      </View>
      <Text style={{ position: 'absolute', left: 100, top: 135, color: '#B32728', fontSize: 32 }}>→</Text>
      <Text style={{ position: 'absolute', left: 18, bottom: 0, fontSize: 14 }}>スマホ</Text>
    </View>
    <Note>{platform === 'ios' ? 'iPhoneの上側を、底に近づけてね。' : 'スマホの背面を、底に近づけてね。'}{'\n'}読み取れるまで、少し待ってね。</Note>
  </View>;
}
