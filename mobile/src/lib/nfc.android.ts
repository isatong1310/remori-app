import NfcManager, { NfcAdapter, NfcError, NfcEvents, NfcTech, type TagEvent } from 'react-native-nfc-manager';
import { androidNavigation } from './android-navigation';
import { readNdefTarget, type TagTarget } from './tag-url';

export const touchGuide = 'REMORIの底にタッチしてね。';
let pending = false;

// AndroidはOSの読取画面を開かず、ScanView/RelinkScanから取り消せるReader Modeを使う。
// NDEFの通知には本文も入っているので、別のrequestTechnologyを待って取消と競合させない。
export async function scanTag(signal: AbortSignal, alertMessage = touchGuide): Promise<TagTarget | null> {
  if (pending || signal.aborted) return null;
  pending = true;
  const release = androidNavigation.hold(undefined, true);
  let registering = false;
  type Result = { tag: TagEvent } | { disabled: true } | null;
  let finish!: (result: Result) => void;
  const discovered = new Promise<Result>(resolve => { finish = resolve; });
  const cancel = () => finish(null);
  signal.addEventListener('abort', cancel);
  try {
    if (!(await NfcManager.isSupported(NfcTech.Ndef))) throw new Error('このスマホでは、タッチして開けないみたい。');
    if (signal.aborted) return null;
    await NfcManager.start();
    if (signal.aborted) return null;
    if (!(await NfcManager.isEnabled())) throw new Error('タッチして開く設定を、確かめてね。');
    if (signal.aborted) return null;
    NfcManager.setEventListener(NfcEvents.DiscoverTag, tag => finish({ tag }));
    NfcManager.setEventListener(NfcEvents.StateChanged, ({ state }) => { if (state === 'off') finish({ disabled: true }); });
    registering = true;
    await NfcManager.registerTagEvent({
      isReaderModeEnabled: true,
      // NDEFを省略するフラグは付けない。NTAG以外のNDEFタグも今までどおり読む。
      readerModeFlags: NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B | NfcAdapter.FLAG_READER_NFC_F | NfcAdapter.FLAG_READER_NFC_V,
    });
    if (signal.aborted) return null;
    const result = await discovered;
    if (signal.aborted || !result) return null;
    if ('disabled' in result) throw new Error('タッチして開く設定を、確かめてね。');
    const target = readNdefTarget(result.tag.ndefMessage ?? []);
    if (!target) throw new Error(alertMessage);
    return target;
  } catch (error) {
    if (signal.aborted || error instanceof NfcError.UserCancel) return null;
    if (error instanceof NfcError.NfcErrorBase) throw new Error('うまく読み取れなかったよ。もう一度、タッチしてみてね。');
    throw error;
  } finally {
    signal.removeEventListener('abort', cancel);
    // 登録中の取消でも、登録の返事を待ってから解除する。次の読取を古い後片づけで止めない。
    try {
      if (registering) {
        NfcManager.setEventListener(NfcEvents.DiscoverTag, null);
        NfcManager.setEventListener(NfcEvents.StateChanged, null);
        await NfcManager.unregisterTagEvent().catch(() => undefined);
      }
    } finally { release(); pending = false; }
  }
}
