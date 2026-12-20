import { useEffect, useMemo, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { Animated, Easing, PanResponder, Platform, ScrollView, StyleSheet, View, type PanResponderGestureState, type ViewStyle } from 'react-native';
import { Pressable } from './feedback-pressable';
import { Text } from './ui';
import { TextButton } from './journey-ui';
import { BookPaper, BookRings } from './book-paper';
import { openBookArt, paperColors as c } from '../../assets/remori/book-open';
import { tripDates, tripName, volumeName, type HomeBook } from '../lib/home';
import { bookTitle } from '../lib/book-title';
import { registeredTrips } from '../lib/shelf';
import { BOOK_LEAVES, clampLeaf, finishTurn, shouldStartTurn, tripOnLeaf, turnProgress } from '../lib/book-reader';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { feedback } from '../lib/feedback';
import { theme as t } from '../theme';
import { useTextLayout } from '../lib/text-layout';

export function BookContents({ book, open, rename, retry }: { book: HomeBook; open?: (id: string) => void; rename?: () => void; retry?: () => void }) {
  const { fontScale } = useTextLayout();
  const [index, setIndex] = useState(0), [turn, setTurn] = useState<{ from: number; to: number } | null>(null);
  const [width, setWidth] = useState(320);
  const [phase] = useState(() => new Animated.Value(0));
  const busy = useRef(false), currentTurn = useRef<typeof turn>(null), lastProgress = useRef(0), destination = useRef<number | null>(null);
  const dragDirection = useRef(1);
  const lastMovedAt = useRef(0);
  const reduced = useReducedMotion();
  useEffect(() => () => phase.stopAnimation(), [phase]);
  useEffect(() => {
    if (reduced) {
      const active = currentTurn.current;
      phase.stopAnimation(() => {
        if (!active || currentTurn.current !== active) return;
        setIndex(destination.current ?? active.to); feedback('page');
        currentTurn.current = null; destination.current = null; busy.current = false; setTurn(null);
      });
    }
  }, [reduced, phase]);
  function begin(to: number) {
    to = clampLeaf(to);
    if (busy.current || to === index) return false;
    if (reduced) { setIndex(to); feedback('page'); return false; }
    busy.current = true; lastProgress.current = 0;
    const next = { from: index, to }; currentTurn.current = next;
    phase.setValue(0); setTurn(next); return true;
  }
  function settle(commit: boolean) {
    const active = currentTurn.current;
    if (!active) return;
    Animated.timing(phase, { toValue: commit ? 1 : 0, duration: Math.max(90, 420 * (commit ? 1 - lastProgress.current : lastProgress.current)), easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
      if (!finished || currentTurn.current !== active) return;
      if (commit) { setIndex(active.to); feedback('page'); }
      // 目次からは、選んだページまで1回でめくる。
      currentTurn.current = null; destination.current = null; busy.current = false; setTurn(null);
    });
  }
  function move(to: number) {
    if (busy.current) return;
    destination.current = clampLeaf(to);
    if (begin(to)) settle(true);
    else destination.current = null;
  }
  // 縦スクロールと端からのOSの戻る操作を奪わない。横方向が決まってから紙を持つ。
  function canDrag(g: PanResponderGestureState) {
    const direction = g.dx < 0 ? 1 : -1;
    const accepted = shouldStartTurn(g, index, busy.current);
    if (accepted) dragDirection.current = direction;
    return accepted;
  }
  // eslint-disable-next-line react-hooks/refs
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_event, g) => canDrag(g),
    onMoveShouldSetPanResponder: (_event, g) => canDrag(g),
    onPanResponderGrant: () => { if (!reduced) begin(index + dragDirection.current); },
    onPanResponderMove: (event, g) => {
      lastMovedAt.current = event.nativeEvent.timestamp;
      const active = currentTurn.current;
      if (!active) return;
      const direction = Math.sign(active.to - active.from);
      lastProgress.current = -g.dx * direction < 0 ? 0 : turnProgress(g.dx, width);
      phase.setValue(lastProgress.current);
    },
    onPanResponderRelease: (event, g) => {
      const direction = currentTurn.current ? Math.sign(currentTurn.current.to - currentTurn.current.from) : g.dx < 0 ? 1 : -1;
      const commit = finishTurn(g.dx, g.vx, width, direction, event.nativeEvent.timestamp - lastMovedAt.current);
      if (reduced) { if (commit) move(index + direction); } else settle(commit);
    },
    onPanResponderTerminate: () => settle(false),
    onPanResponderTerminationRequest: () => false,
  // 紙を持つ間の再描画でresponderを作り直すと、移動量が途中で0へ戻る。
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [index, reduced, width]);
  const forward = !turn || turn.to > turn.from;
  const angle = phase.interpolate({ inputRange: [0, 1], outputRange: forward ? ['0deg', '-180deg'] : ['-180deg', '0deg'] });
  const frontOpacity = phase.interpolate({ inputRange: [0, .499, .5, 1], outputRange: forward ? [1, 1, 0, 0] : [0, 0, 1, 1] });
  function leaf(at: number, interactive: boolean) {
    const page = tripOnLeaf(book, at);
    return <BookPaper cover={at === 0} blank={at >= 2 && !page}><ScrollView key={at} testID={interactive ? 'book-leaf-scroll' : undefined} style={at >= 2 ? { marginBottom: Math.max(44, 24 * fontScale + 16) } : undefined} contentContainerStyle={[s.content, at >= 2 && { paddingBottom: 16 }]} pointerEvents={interactive ? 'auto' : 'none'}>
      {at === 0 ? <View testID="book-cover-page" style={s.cover}>
        <Image source={openBookArt.knot} contentFit="contain" style={{ width: 145, height: 145 * 213 / 320 }} accessible={false} />
        <Text style={s.muted}>{volumeName(book.volume)}</Text><Text testID="book-contents-title" accessibilityRole="header" style={s.title}>{bookTitle(book)}</Text>
        {rename && <TextButton onPress={rename}>名前を変える</TextButton>}
      </View> : at === 1 ? <View testID="trip-timeline" style={{ gap: 12 }}>
        <Text accessibilityRole="header" style={s.title}>{volumeName(book.volume)}の目次</Text><Text style={s.muted}>思い出を登録した順　↓</Text>
        {registeredTrips(book).map((trip, i) => <Pressable key={trip.id} sound={false} accessibilityRole="button" accessibilityLabel={`${tripDates(trip) || '日付なし'}、${tripName(trip)}の目次`} onPress={() => move(i + 2)} style={s.row}>
          <Text style={s.number}>{String(i + 1).padStart(2, '0')}</Text><View style={{ flex: 1, gap: 4 }}><Text style={{ fontSize: 17, lineHeight: 26 }}>{tripName(trip)}</Text><Text style={s.muted}>{tripDates(trip) || '日付なし'}</Text></View><Text>›</Text>
        </Pressable>)}
      </View> : page ? <View testID="book-trip-page" style={{ gap: 10 }}>
        <Text style={s.muted}>{page.status === 'served' ? '結んだ思い出' : '準備中'}</Text>
        {page.photo && <BookPhoto key={page.photo} uri={page.photo} retry={retry} />}
        <Text accessibilityRole="header" style={s.title}>{tripName(page)}</Text>
        {!!tripDates(page) && <Text style={s.muted}>{tripDates(page)}</Text>}{page.placeName && <Text style={s.muted}>{page.placeName}</Text>}
        {open && <Pressable accessibilityRole="button" onPress={() => open(page.id)} style={s.open}><Text style={{ color: t.color.action, textAlign: 'center' }}>{['registered', 'collecting'].includes(page.status ?? '') ? '思い出の準備をつづける' : 'REMORIと、この思い出を開く'}</Text></Pressable>}
      </View> : null}
    </ScrollView>{at >= 2 && <Text testID={page ? 'book-page-number' : 'book-blank-page'} style={s.pageNumber}>{at - 1}</Text>}</BookPaper>;
  }
  return <View testID="books-current" style={{ flex: 1, minHeight: 0, gap: 12, overflow: 'hidden' }}>
    <View testID="book-page" onLayout={event => setWidth(event.nativeEvent.layout.width)} {...pan.panHandlers} style={[s.book, Platform.OS === 'web' && { touchAction: 'pan-y' } as ViewStyle]}>
      <View style={[s.stack, { transform: [{ translateX: 5 }, { translateY: 5 }] }]} /><View style={[s.stack, { transform: [{ translateX: 2 }, { translateY: 2 }] }]} />
      <View style={{ flex: 1 }} aria-hidden={!!turn}>{leaf(turn ? forward ? turn.to : turn.from : index, !turn)}</View>
      {turn && <Animated.View testID="book-turning-sheet" pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, { transformOrigin: 'left center', transform: [{ perspective: 1200 }, { rotateY: angle }], shadowColor: '#68512e', shadowOpacity: .22, shadowRadius: 10, elevation: 4 }]}>
        <BookPaper back />
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: frontOpacity }]}>{leaf(forward ? turn.from : turn.to, false)}</Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#60451f', opacity: phase.interpolate({ inputRange: [0, .5, 1], outputRange: [0, .16, 0] }), borderRadius: 8 }]} />
      </Animated.View>}
      <BookRings />
      {!turn && <><Pressable testID="book-edge-previous" sound={false} accessibilityLabel="前へ" accessibilityRole="button" disabled={index === 0} onPress={() => move(index - 1)} style={[s.edge, { left: 0 }]} /><Pressable testID="book-edge-next" sound={false} accessibilityLabel="後ろへ" accessibilityRole="button" disabled={index === BOOK_LEAVES - 1} onPress={() => move(index + 1)} style={[s.edge, { right: 0 }]} /></>}
    </View>
    <View style={s.controls}>
      <Pressable testID="book-previous" sound={false} accessibilityRole="button" accessibilityLabel="前へ" accessibilityState={{ disabled: index === 0 || !!turn }} disabled={index === 0 || !!turn} onPress={() => move(index - 1)} style={s.arrow}><Text>‹</Text></Pressable>
      <Text accessibilityLiveRegion="polite" style={s.muted}>{index === 0 ? '表紙' : index === 1 ? '目次' : `${index - 1} / 6 ページ`}</Text>
      <Pressable testID="book-next" sound={false} accessibilityRole="button" accessibilityLabel="後ろへ" accessibilityState={{ disabled: index === BOOK_LEAVES - 1 || !!turn }} disabled={index === BOOK_LEAVES - 1 || !!turn} onPress={() => move(index + 1)} style={s.arrow}><Text>›</Text></Pressable>
    </View>
  </View>;
}
function BookPhoto({ uri, retry }: { uri: string; retry?: () => void }) {
  const [waiting, setWaiting] = useState(false);
  const [loaded, setLoaded] = useState(false), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  useEffect(() => { if (loaded || failed) return; const timer = setTimeout(() => setWaiting(true), 120); return () => clearTimeout(timer); }, [loaded, failed, attempt]);
  return <View style={{ gap: 8 }}><View style={{ aspectRatio: 16 / 10, borderRadius: 4, overflow: 'hidden' }}>
    {!loaded && !failed && waiting && <View testID="book-photo-skeleton" style={[StyleSheet.absoluteFill, { backgroundColor: c.skeleton }]} />}
    <Image key={attempt} source={{ uri }} cachePolicy="memory" contentFit="cover" transition={0} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} style={StyleSheet.absoluteFill} />
  </View>{failed && <TextButton onPress={() => { setFailed(false); setAttempt(value => value + 1); retry?.(); }}>もう一度、確かめる</TextButton>}</View>;
}
const s = StyleSheet.create({
  book: { flex: 1, marginLeft: 12, marginRight: 6, minHeight: 180 },
  stack: { position: 'absolute', inset: 0, backgroundColor: c.back, borderColor: c.edge, borderWidth: 1, borderRadius: 8 },
  content: { flexGrow: 1, paddingLeft: 30, paddingRight: 22, paddingTop: 28, paddingBottom: 56 },
  cover: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 18 },
  title: { fontSize: 22, lineHeight: 34, color: '#4b3923' },
  muted: { fontSize: 12, lineHeight: 21, color: t.color.muted },
  row: { minHeight: 64, flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderColor: c.edge },
  number: { fontSize: 13, color: '#8c7047' },
  pageNumber: { position: 'absolute', bottom: 17, alignSelf: 'center', fontSize: 13, lineHeight: 20, color: '#715d40' },
  open: { minHeight: 48, padding: 12, borderWidth: 1, borderColor: c.edge, borderRadius: 8 },
  edge: { position: 'absolute', width: 22, top: 30, bottom: 30 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { minWidth: 48, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
});
