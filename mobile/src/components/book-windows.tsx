import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { bookWindows } from '../lib/home-alive';
import { tripName, type HomeBook } from '../lib/home';
import { registeredTrips } from '../lib/shelf';
import { theme as t } from '../theme';
import { Text } from './ui';
import { Pressable } from './feedback-pressable';
import { useTextLayout } from '../lib/text-layout';

export function BookWindows({ book, selectedId, select }: { book: HomeBook; selectedId?: string; select?: (id: string) => void }) {
  const { width, largeText } = useTextLayout();
  const wrap = !!select && (width < 360 || largeText);
  const ordered = registeredTrips(book);
  const pages = select ? Array.from({ length: 6 }, (_, i) => ordered[i] ?? null) : bookWindows(book);
  return <View testID="book-windows" style={[s.windows, wrap && { flexWrap: 'wrap' }]}>{pages.map((page, index) => {
    const chosen = !!page && page.id === selectedId;
    const label = `${page?.position ?? index + 1}ページ：${page ? `${tripName(page)}、${page.status === 'served' ? '結んだ思い出' : '準備中'}` : 'まだ結んでいない'}`;
    const style = [s.window, wrap && { flexBasis: '30%' as const }, !!select && { minHeight: 44, minWidth: 44 }, !!page && s.filled, chosen && s.selected];
    const content = <>
      {page?.photo ? <Image source={{ uri: page.photo }} cachePolicy="memory" contentFit="cover" style={StyleSheet.absoluteFill} /> : <Text style={{ color: page ? t.color.action : t.color.muted, fontSize: 14 }}>{index + 1}</Text>}
      {!!page && <View style={[s.mark, chosen && { backgroundColor: t.color.action }]}><Text allowFontScaling={false} style={{ fontSize: 10, lineHeight: 14, color: chosen ? t.color.background : t.color.action }}>{chosen ? '●' : page.status === 'served' ? '✓' : '…'}</Text></View>}
    </>;
    return select && page ? <Pressable key={index} sound={false} accessibilityRole="button" accessibilityLabel={label} accessibilityHint="この思い出の目次を表示する" accessibilityState={{ selected: chosen }} onPress={() => select(page.id)} style={style}>{content}</Pressable>
      : <View key={index} accessible accessibilityRole="image" accessibilityLabel={label} style={style}>{content}</View>;
  })}</View>;
}
const s = StyleSheet.create({ windows: { flexDirection: 'row', gap: 5, width: '100%' }, window: { flex: 1, aspectRatio: .82, borderWidth: 1, borderStyle: 'dashed', borderColor: t.color.line, borderRadius: 7, backgroundColor: '#f4eee4', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, filled: { borderStyle: 'solid', borderColor: '#d9b970', backgroundColor: '#fff4d6' }, selected: { borderWidth: 2, borderColor: t.color.action }, mark: { position: 'absolute', right: 2, bottom: 2, borderRadius: 8, backgroundColor: '#fffefc', width: 14, height: 14, alignItems: 'center' } });
