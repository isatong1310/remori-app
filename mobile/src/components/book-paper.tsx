import type { PropsWithChildren } from 'react';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { openBookArt, paperColors as c } from '../../assets/remori/book-open';

export function BookPaper({ children, back = false, blank = false, cover = false }: PropsWithChildren<{ back?: boolean; blank?: boolean; cover?: boolean }>) {
  return <View style={[s.paper, back && { backgroundColor: c.back }]}>
    <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}>
      <Image accessible={false} source={cover ? openBookArt.cover : openBookArt.paper} contentFit="cover" style={StyleSheet.absoluteFill}/>
      {!blank && (cover ? <Image accessible={false} source={openBookArt.wave} contentFit="cover" style={s.wave}/> : <Image accessible={false} source={openBookArt.paperWave} contentFit="contain" style={s.paperWave}/>)}
      <Image accessible={false} source={openBookArt.left} contentFit="cover" style={{position:'absolute',left:0,top:0,bottom:0,width:4}}/>
      <Image accessible={false} source={openBookArt.right} contentFit="cover" style={{position:'absolute',right:0,top:0,bottom:0,width:4}}/>
      <Image accessible={false} source={openBookArt.top} contentFit="cover" style={{position:'absolute',left:0,right:0,top:0,height:4}}/>
      <Image accessible={false} source={openBookArt.bottom} contentFit="cover" style={{position:'absolute',left:0,right:0,bottom:0,height:4}}/>
    </View>
    {children}
  </View>;
}
export function BookRings() {
  return <View pointerEvents="none" aria-hidden style={s.rings}>{[0, 1].map(i => <Image key={i} accessible={false} source={openBookArt.ring} contentFit="contain" style={{width:38,height:38*118/223}}/>)}</View>;
}
export function BookSkeleton() {
  return <View testID="book-skeleton" accessibilityState={{ busy: true }} accessibilityLabel="本の目次" style={{ padding: 30, gap: 24 }}>
    {[.65, 1, .8, 1, .72].map((width, i) => <View key={i} style={{ height: i ? 38 : 24, width: `${width * 100}%`, borderRadius: 5, backgroundColor: c.skeleton }} />)}
  </View>;
}
const s = StyleSheet.create({
  paper: { flex: 1, borderWidth: 1, borderColor: c.edge, borderRadius: 8, backgroundColor: c.paper, overflow: 'hidden' },
  wave: { position: 'absolute', bottom: 4, left: 4, right: 4, height: 75 },
  paperWave: { position: 'absolute', bottom: 0, right: 0, width: 90, height: 50 },
  rings: { position: 'absolute', left: -12, top: '12%', bottom: '15%', justifyContent: 'space-between', width: 38, zIndex: 4 },
});
