import { AppState, View } from 'react-native';
import { useEffect, useRef } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Button, ErrorLine, Text, TextButton } from '../components/journey-ui';
import { ReflectionShelf } from '../components/reflection-shelf';
import { BookReader } from './book-reader';
import { type RenameBook } from '../lib/book-title';
import { type HomeBook } from '../lib/home';
import { shelfBooks } from '../lib/shelf';
import type { OwnerStatus } from '../lib/status';
import { theme as t } from '../theme';
import { TabPage, tabStyles } from './main-tabs';
import { feedback } from '../lib/feedback';

export const freePages = (book: HomeBook) => Math.max(0, 6 - book.pages.filter(page => page.status !== null).length);

export function BooksTab({ status, scan, error, retry, register = scan, open, rename }: { status: OwnerStatus | null; rename?: RenameBook; scan: () => void; error?: string | null; retry: () => void; register?: () => void; open?: (id: string) => void }) {
  const { bookId } = useLocalSearchParams<{ bookId?: string }>();
  const latestRetry = useRef(retry), previous = useRef(status?.books);
  useEffect(() => { latestRetry.current = retry; }, [retry]);
  const pending = status?.books.some(book => book.pages.some(page => page.renderStatus === 'queued' || page.renderStatus === 'rendering')) ?? false;
  useEffect(() => {
    if (!pending) return;
    const refresh = () => { if (AppState.currentState === 'active') latestRetry.current(); };
    const timer = setInterval(refresh, 10_000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [pending]);
  useEffect(() => {
    const before = new Map(previous.current?.flatMap(book => book.pages.map(page => [page.id, page.renderStatus] as const)));
    if (status?.books.some(book => book.pages.some(page => page.renderStatus === 'done' && ['queued', 'rendering'].includes(before.get(page.id) ?? '')))) feedback('videoReady');
    previous.current = status?.books;
  }, [status?.books]);
  const books = status ? shelfBooks(status.books) : [];
  const selected = books.find(book => book.id === bookId);
  if (bookId) return <BookReader key={bookId} bookId={bookId} book={selected} loading={!status && !error} error={error} retry={retry} open={open} rename={rename} />;
  return <TabPage title="思い出の本棚">
    <Text style={{fontSize:14,lineHeight:24,textAlign:'center',color:t.color.muted}}>ひとつの思い出が1ページ。6つで1冊になるよ。</Text>
    <ErrorLine>{error}</ErrorLine>
    {!status ? <View accessibilityState={{busy:!error}} style={tabStyles.card}>{error?<Button secondary onPress={retry}>もう一度、確かめる</Button>:<Text>本棚を、ひらいているよ。</Text>}</View> : <><ReflectionShelf books={books}/>{error&&<TextButton onPress={retry}>本棚を読み直す</TextButton>}</>}
    {status && !status.books.some(book => book.pages.some(page => page.status !== null)) && <Button secondary onPress={register}>ホームで、思い出を話そう</Button>}
    <View testID="in-book" style={{ gap: 12, paddingVertical: 16 }}><Text style={{ color: t.color.muted, fontSize: 13, lineHeight: 22 }}>動画・話したこと・じぶんの変化は、さわってから30分。目次とマップは、いつでも見られるよ。</Text><Button secondary onPress={scan}>REMORIの底を読み取る</Button></View>
  </TabPage>;
}
