import type { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';
import { theme as t } from '../theme';

// 白いカードと背の線だけで本を表す。文字拡大時は内容に合わせて伸びる。
export function MemoryBook({ children, complete = false, selected = false }: PropsWithChildren<{ complete?: boolean; selected?: boolean }>) {
  return <View style={[s.cover, selected && { borderColor: t.color.action, backgroundColor: t.color.soft }]}>
    <View style={s.copy}>{children}</View>
    {complete && <View accessible={false} style={s.complete} />}
  </View>;
}

export function BookShelf({ children }: PropsWithChildren) {
  return <View style={s.books}>{children}</View>;
}

const s = StyleSheet.create({
  cover: { flex: 1, minHeight: 150, borderWidth: 1, borderLeftWidth: 5, borderColor: t.color.line, backgroundColor: t.color.surface, borderRadius: 18 },
  copy: { gap: 10, padding: 18 },
  complete: { height: 3, width: 40, alignSelf: 'center', marginBottom: 14, borderRadius: 2, backgroundColor: t.color.action },
  books: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'stretch' },
});
