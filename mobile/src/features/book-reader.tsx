import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useNavigation } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { BookContents } from '../components/book-contents';
import { BookPaper, BookRings, BookSkeleton } from '../components/book-paper';
import { ShelfBookTransition } from '../components/shelf-book-transition';
import { BookTitleEditor } from '../components/book-title-editor';
import { Button, ErrorLine, Text, TextButton } from '../components/journey-ui';
import { bookOrigin, shouldShowBookSkeleton } from '../lib/book-reader';
import type { HomeBook } from '../lib/home';
import type { RenameBook } from '../lib/book-title';
import { NEXT_BOOK_ID } from '../lib/shelf';
import { useReducedMotion } from '../lib/use-reduced-motion';
import { useScreenBack } from '../lib/use-screen-back';

export function BookReader({ bookId, book, loading, error, retry, open, rename }: {
  bookId: string; book?: HomeBook; loading: boolean; error?: string | null; retry: () => void; open?: (id: string) => void; rename?: RenameBook;
}) {
  const navigation = useNavigation(), reduced = useReducedMotion();
  const [origin] = useState(() => bookOrigin.get(bookId));
  const [opening, setOpening] = useState(!!origin && !reduced), [closing, setClosing] = useState(false), [leaving, setLeaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const exit = useRef<(() => void) | null>(null);
  const back = () => router.canGoBack() ? router.back() : router.replace('/?tab=books');
  function close(action = back) {
    if (exit.current) return;
    exit.current = action;
    setOpening(false);
    if (reduced || !origin) setLeaving(true); else setClosing(true);
  }
  useScreenBack(() => close());
  const canLeave = leaving || (reduced && closing);
  usePreventRemove(!canLeave, ({ data }) => close(() => navigation.dispatch(data.action)));
  useEffect(() => { if (canLeave) exit.current?.(); }, [canLeave]);
  return <View testID="book-reader" style={{ flex: 1, width: '100%', maxWidth: 430, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 6 }}>
    <View style={{ alignSelf: 'flex-start' }}><TextButton onPress={() => close()}>本棚に戻る</TextButton></View>
    {book ? <><ErrorLine>{error}</ErrorLine>{error && <TextButton onPress={retry}>もう一度、確かめる</TextButton>}<BookContents key={book.id} book={book} open={open} retry={retry} rename={rename && book.id !== NEXT_BOOK_ID ? () => setEditing(true) : undefined} /></> : <View style={{ flex: 1, marginLeft: 12, marginBottom: 44 }}><BookPaper>
      {shouldShowBookSkeleton(book, loading) ? <BookSkeleton /> : <ScrollView contentContainerStyle={{ padding: 28, gap: 20 }}><Text>目次を、いまは読み込めなかったよ。</Text><ErrorLine>{error}</ErrorLine><Button secondary onPress={retry}>もう一度、確かめる</Button></ScrollView>}
    </BookPaper><BookRings /></View>}
    {editing && book && rename && <BookTitleEditor book={book} rename={rename} close={() => setEditing(false)} />}
    {origin && !reduced && (opening || closing) && <ShelfBookTransition key={closing ? 'close' : 'open'} origin={origin} book={book} closing={closing} close={() => close()} done={() => { if (closing) setLeaving(true); else setOpening(false); }} />}
  </View>;
}
