import NfcManager, { NfcError, NfcTech } from 'react-native-nfc-manager';
import { readNdefTarget, type TagTarget } from './tag-url';

export const touchGuide = 'REMORIの底にタッチしてね。';
let pending = false;
export async function scanTag(signal: AbortSignal, alertMessage = touchGuide): Promise<TagTarget | null> {
  if (pending || signal.aborted) return null;
  pending = true;
  const cancel = () => { void NfcManager.cancelTechnologyRequest().catch(() => undefined); };
  signal.addEventListener('abort', cancel);
  try {
    if (!(await NfcManager.isSupported(NfcTech.Ndef))) throw new Error('このスマホでは、タッチして開けないみたい。');
    if (signal.aborted) return null;
    await NfcManager.start();
    if (signal.aborted) return null;
    if (!(await NfcManager.isEnabled())) throw new Error('タッチして開く設定を、確かめてね。');
    if (signal.aborted) return null;
    await NfcManager.requestTechnology(NfcTech.Ndef, { alertMessage });
    if (signal.aborted) return null;
    const tag = await NfcManager.getTag();
    if (signal.aborted) return null;
    const target = readNdefTarget(tag?.ndefMessage ?? []);
    if (!target) throw new Error(alertMessage);
    return target;
  } catch (error) {
    if (signal.aborted || error instanceof NfcError.UserCancel) return null;
    if (error instanceof NfcError.NfcErrorBase) throw new Error('うまく読み取れなかったよ。もう一度、タッチしてみてね。');
    throw error;
  } finally {
    signal.removeEventListener('abort', cancel);
    await NfcManager.cancelTechnologyRequest().catch(() => undefined);
    pending = false;
  }
}
