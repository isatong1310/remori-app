import { useRef, useState } from 'react';
import { Modal, TextInput } from 'react-native';
import { Button, ErrorLine, Screen, Text, fieldStyle } from './ui';
import { bookTitle, bookTitleInput, normalizeBookTitle, titleFailure, type RenameBook } from '../lib/book-title';
import type { HomeBook } from '../lib/home';
import { theme as t } from '../theme';

export function BookTitleEditor({ book, rename, close }: { book: HomeBook; rename: RenameBook; close: () => void }) {
  const [value, setValue] = useState(bookTitle(book));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  async function decide() {
    if (sending.current) return;
    const title = normalizeBookTitle(value);
    if (title === (book.title ?? null)) { close(); return; }
    sending.current = true; setBusy(true); setError(null);
    try { await rename(book.id, title); close(); }
    catch { setError(titleFailure); }
    finally { sending.current = false; setBusy(false); }
  }
  return <Modal visible animationType="none" onRequestClose={() => { if (!sending.current) close(); }}>
    <Screen title="名前を変える" footer={<><Button busy={busy} onPress={() => void decide()}>決める</Button><Button secondary disabled={busy} onPress={close}>やめる</Button></>}>
      <Text accessibilityRole="header">本の名前</Text>
      <TextInput testID="book-title-input" accessibilityLabel="本の名前（12文字まで）" value={value} onChangeText={text => setValue(bookTitleInput(text))}
        autoFocus editable={!busy} multiline={false} maxLength={24} returnKeyType="done" onSubmitEditing={() => void decide()}
        style={[fieldStyle.input, { fontFamily: t.font.ja }]} />
      <Text style={{ color: t.color.muted, fontSize: 14 }}>本の表紙に出る名前だよ。</Text>
      <ErrorLine>{error}</ErrorLine>
    </Screen>
  </Modal>;
}
