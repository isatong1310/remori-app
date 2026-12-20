import { useRef, useState } from 'react';
import Graphemer from 'graphemer';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StyleSheet, Text as NativeText, View } from 'react-native';
import { Pressable } from './feedback-pressable';
import { Text } from './ui';
import { bookTitle, type RenameBook } from '../lib/book-title';
import { volumeName, type HomeBook } from '../lib/home';
import { shelfBooks } from '../lib/shelf';
import { shelfVideoState } from '../lib/shelf-video';
import { useTextLayout } from '../lib/text-layout';
import { bookOrigin } from '../lib/book-reader';
import { theme as t } from '../theme';

// 余白を切った画像の寸法と、本体の接地点。途中の本は底に影があるので箱の下端では合わせない。
// 元画像で測った位置は review/1031_02/assets.json に残す。2つの本は輪郭が違うため重ねて遷移しない。
const covers = {
  progress: { source: require('../../assets/remori/shelf/book-in-progress.webp'), ratio: 323 / 450, foot: .977843 },
  complete: { source: require('../../assets/remori/shelf/book-complete.webp'), ratio: 331 / 450, foot: .992987 },
};
const boardRatio = 114 / 1050, boardSurface = .45;
const boundPages = (book: HomeBook) => book.pages.filter(page => page.status === 'served').length;
const nextWords = (book: HomeBook) => `この本は、あと${6 - boundPages(book)}ページでできあがるよ。`;
const titleGraphemes = new Graphemer();

export function ReflectionShelf({ books }: { books: HomeBook[]; open?: (id: string) => void; rename?: RenameBook }) {
  const coverViews = useRef(new Map<string, View>());
  const { width, largeText } = useTextLayout();
  const [shelfWidth, setShelfWidth] = useState(Math.min(width, 430) - 40);
  const visibleBooks = shelfBooks(books);
  const columns = largeText ? 1 : 2;
  const rows = Array.from({ length: Math.ceil(visibleBooks.length / columns) }, (_, index) => visibleBooks.slice(index * columns, (index + 1) * columns));
  const bookWidth = Math.min(180, (shelfWidth - 24) / columns - 8);
  const boardHeight = shelfWidth * boardRatio;
  const stageHeight = bookWidth * covers.complete.ratio + 20;
  const shelfBottom = boardHeight * (1 - boardSurface);
  return <View testID="memory-bookshelf" onLayout={event => setShelfWidth(event.nativeEvent.layout.width)} style={s.shelf}>
    {rows.length ? rows.map((row, index) => {
      const unfinished = row.find(book => boundPages(book) < 6);
      // 2冊の間や大きい文字の横には無理に置かず、次の変化を伝える文だけ残す。
      const guideBeside = row.length === 1 && !largeText && unfinished;
      return <View key={row[0].id} testID={`shelf-row-${index + 1}`} style={{ gap: 12 }}>
        <View>
          <View pointerEvents="none" aria-hidden style={[s.board, { top: stageHeight - boardHeight * boardSurface }]}>
            <Image testID={`shelf-board-${index + 1}`} source={require('../../assets/remori/shelf/shelf-board.webp')} contentFit="contain" style={{ width: shelfWidth, height: boardHeight }} />
          </View>
          <View style={s.row}>
            {row.map(book => {
              const bound = boundPages(book), started = book.pages.filter(page => page.status !== null).length;
              const cover = bound === 6 ? covers.complete : covers.progress;
              const imageHeight = bookWidth * cover.ratio;
              return <Pressable key={book.id} testID={`shelf-book-${book.volume}`} sound="select" accessibilityRole="button" accessibilityLabel={`${bookTitle(book)}、${volumeName(book.volume)}、6ページのうち${bound}ページを結んだ${started > bound ? `、${started - bound}ページは準備中` : ''}${shelfVideoState(book) ? `、${shelfVideoState(book)}` : ''}。目次をひらく`} onPress={() => {
                const go = () => router.push({ pathname: '/books/[bookId]', params: { bookId: book.id } });
                // 押下時だけ測る。map内のイベントをrenderと誤判定するため、この行だけ除外。
                // eslint-disable-next-line react-hooks/refs
                const view = coverViews.current.get(book.id);
                if (!view) { go(); return; }
                view.measureInWindow((x, y, width, height) => { bookOrigin.set({ bookId: book.id, x, y, width, height, complete: bound === 6 }); go(); });
              }} style={s.bookButton}>
                <View aria-hidden style={{ width: '100%', height: stageHeight + shelfBottom, alignItems: 'center' }}>
                  <View collapsable={false} ref={node => { if (node) coverViews.current.set(book.id, node); else coverViews.current.delete(book.id); }} style={{ width: bookWidth, height: imageHeight, position: 'absolute', top: stageHeight - imageHeight * cover.foot }}>
                    <Image testID={`shelf-cover-${book.volume}`} source={cover.source} contentFit="contain" transition={0} style={{ width: bookWidth, height: imageHeight }} />
                    <CoverTitle book={book} complete={bound === 6} width={bookWidth} />
                    {bound === 6 && <Image testID={`shelf-cord-${book.volume}`} pointerEvents="none" accessible={false} source={require('../../assets/remori/shelf/book-complete-cord.png')} contentFit="contain" transition={0} style={{ position: 'absolute', left: 0, top: 0, width: bookWidth, height: imageHeight }} />}
                  </View>
                </View>
                <View style={s.caption}>
                    <Text style={s.volume}>{volumeName(book.volume)}</Text>
                    {shelfVideoState(book) && <Text testID={`shelf-video-${book.volume}`} style={[s.state, { color: t.color.action }]}>{shelfVideoState(book)}</Text>}
                  <View aria-hidden style={s.progress}>{Array.from({ length: 6 }, (_, page) => <View key={page} style={[s.pageMark, page < bound && s.bound]} />)}</View>
                  <Text style={s.count}>{bound} / 6 ページ</Text>
                  {bound === 6 ? <Text style={s.state}>できあがった本</Text> : started > bound ? <Text style={s.state}>{started - bound}ページは準備中</Text> : null}
                  {bound < 6 && !guideBeside && <Text testID={`shelf-next-${book.volume}`} style={[s.next, { textAlign: 'center' }]}>{nextWords(book)}</Text>}
                </View>
              </Pressable>;
            })}
            {row.length === 1 && !largeText && <View style={s.guideSlot}>
              {guideBeside && <>
                <Text testID={`shelf-next-${unfinished.volume}`} style={s.next}>{nextWords(unfinished)}</Text>
                <Image testID="shelf-remori" accessible={false} source={require('../../assets/remori/shelf/remori-points.webp')} contentFit="contain" style={{ width: 80, height: 80 * 224 / 240, transform: [{ scaleX: -1 }], marginTop: 8 }} />
              </>}
            </View>}
          </View>
        </View>
      </View>;
    }) : <View testID="shelf-empty" style={{ gap: 4 }}>
      <Text style={s.next}>最初の思い出を結ぶと、ここに本が立つよ。</Text>
      <View style={{ height: 108 + shelfBottom }}>
        <View pointerEvents="none" aria-hidden style={[s.board, { top: 108 - boardHeight * boardSurface }]}>
          <Image testID="shelf-board-empty" source={require('../../assets/remori/shelf/shelf-board.webp')} contentFit="contain" style={{ width: shelfWidth, height: boardHeight }} />
        </View>
        <Image testID="shelf-remori" accessible={false} source={require('../../assets/remori/shelf/remori-points.webp')} contentFit="contain" style={{ width: 80, height: 80 * 224 / 240, position: 'absolute', left: 20, top: 24 }} />
      </View>
    </View>}
  </View>;
}
export function CoverTitle({ book, complete, width }: { book: HomeBook; complete: boolean; width: number }) {
  const letters = titleGraphemes.splitGraphemes(bookTitle(book));
  if (complete) {
    // 縦紐の左、結びの印と波の間に名前をまとめて置く。紐を挟んで分割しない。
    const split = letters.length > 4 ? Math.ceil(letters.length / 2) : letters.length;
    const lines = letters.length > 4 ? [letters.slice(0, split), letters.slice(split)] : [letters];
    const fontSize = Math.min(14, width * .32 / Math.max(4, split)), lineHeight = fontSize * 1.15;
    return <View testID={`shelf-title-${book.volume}`} pointerEvents="none" style={{ position: 'absolute', left: width * .17, top: width * covers.complete.ratio * .605 - lineHeight * lines.length / 2, width: width * .32 }}>
      {lines.map((line, index) => <NativeText key={index} allowFontScaling={false} numberOfLines={1} style={{ fontWeight: '900', fontSize, lineHeight, includeFontPadding: false, color: '#391c06', textAlign: 'center' }}>{line.join('')}</NativeText>)}
    </View>;
  }
  // 元絵の文字の中心（切り出し後）に合わせ、結びの印と波の間に置く。
  const lines = letters.length > 6 ? [letters.slice(0, 6), letters.slice(6)] : [letters];
  // 5文字を基準に6文字は縮小する。小さい端末でも12を下回らせない。
  const fontSize = Math.max(12, width * .106 * 5 / Math.max(5, Math.min(6, letters.length)));
  const lineHeight = fontSize * (lines.length === 2 ? 1.02 : 1.15);
  const centerY = width * covers.progress.ratio * (lines.length === 2 ? .591 : .566);
  const textStyle = { fontWeight: '900' as const, fontSize, lineHeight, includeFontPadding: false, color: '#391c06' };
  return <View testID={`shelf-title-${book.volume}`} pointerEvents="none" style={{ position: 'absolute', left: '13%', top: centerY - lineHeight * lines.length / 2, width: width * .8 }}>
    {lines.map((line, index) => <NativeText key={index} allowFontScaling={false} numberOfLines={1} style={[textStyle, { textAlign: 'center' }]}>{line.join('')}</NativeText>)}
  </View>;
}
const s = StyleSheet.create({
  shelf: { gap: 24 },
  row: { flexDirection: 'row', paddingHorizontal: 12, gap: 8 },
  board: { position: 'absolute', left: 0 },
  bookButton: { flex: 1, minWidth: 0 },
  caption: { alignItems: 'center', gap: 7, paddingTop: 8 },
  volume: { fontSize: 17, lineHeight: 26, textAlign: 'center' },
  progress: { flexDirection: 'row', justifyContent: 'center', gap: 4 },
  pageMark: { width: 10, height: 5, borderWidth: 1, borderColor: t.color.action },
  bound: { backgroundColor: t.color.action },
  count: { fontSize: 13, lineHeight: 22, textAlign: 'center', color: t.color.action },
  state: { fontSize: 12, lineHeight: 21, textAlign: 'center', color: t.color.muted },
  next: { fontSize: 14, lineHeight: 23, color: t.color.muted },
  guideSlot: { flex: 1, minWidth: 0, alignItems: 'center', paddingTop: 10 },
});
