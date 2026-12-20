import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { bookCovers } from '../../assets/remori/book-open';
import type { ShelfOrigin } from '../lib/book-reader';
import { BookPaper, BookRings } from './book-paper';
import { CoverTitle } from './reflection-shelf';
import type { HomeBook } from '../lib/home';

export function ShelfBookTransition({ origin, book, closing, done, close }: { origin: ShelfOrigin; book?: HomeBook; closing: boolean; done: () => void; close: () => void }) {
  const { width, height } = useWindowDimensions();
  const [phase] = useState(() => new Animated.Value(closing ? 1 : 0));
  const latest = useRef(done);
  useEffect(() => { latest.current = done; }, [done]);
  useEffect(() => {
    phase.setValue(closing ? 1 : 0);
    const animation = Animated.timing(phase, { toValue: closing ? 0 : 1, duration: closing ? 560 : 780, easing: Easing.inOut(Easing.cubic), useNativeDriver: true });
    animation.start(({ finished }) => { if (finished) latest.current(); });
    return () => animation.stop();
  }, [closing, phase]);
  const bookWidth = Math.min(320, width - 64), bookHeight = bookWidth * (origin.complete ? 331 : 323) / 450;
  const at = (values: number[]) => phase.interpolate({ inputRange: [0, .55, 1], outputRange: values, extrapolate: 'clamp' });
  return <Modal transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
    <View testID={closing ? 'book-closing' : 'book-opening'} style={{ flex: 1 }} pointerEvents="none" aria-hidden>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', opacity: at([0, .96, .96]) }]} />
      <Animated.View style={{ position: 'absolute', left: (width - bookWidth) / 2, top: (height - bookHeight) / 2, width: bookWidth, height: bookHeight, transform: [
        { translateX: at([origin.x + origin.width / 2 - width / 2, 0, 0]) },
        { translateY: at([origin.y + origin.height / 2 - height / 2, 0, 0]) },
        { scale: at([origin.width / bookWidth, 1, 1]) },
      ] }}>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: at([0, 0, 1]) }]}><BookPaper /><BookRings /></Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: 'left center', transform: [{ perspective: 1000 }, { rotateY: phase.interpolate({ inputRange: [0, .55, 1], outputRange: ['0deg', '0deg', '-165deg'] }) }] }]}>
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: phase.interpolate({ inputRange: [0, .79, .8, 1], outputRange: [0, 0, 1, 1] }) }]}><BookPaper back /></Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: phase.interpolate({ inputRange: [0, .79, .8, 1], outputRange: [1, 1, 0, 0] }) }]}>
            <Image source={origin.complete ? bookCovers.complete : bookCovers.progress} contentFit="fill" style={StyleSheet.absoluteFill} />
            {book && <CoverTitle book={book} complete={origin.complete} width={bookWidth} />}
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </View>
  </Modal>;
}
