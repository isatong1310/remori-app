import { ApiError, type CallApi } from './api';
import type { MediaDevice } from './media-device-types';
import { emptyDraft } from './collection';

export const canDeleteTrip = (status: string | null | undefined) => ['registered', 'collecting', 'cooking', 'simmering'].includes(status ?? '');
export async function deleteTrip(api: CallApi, reference: string, device: Pick<MediaDevice, 'load' | 'save' | 'discard' | 'clear'>) {
  try {
    const result = await api<{ ok: boolean }>(`/api/trips/${reference}`, { method: 'DELETE', body: { confirm: true } });
    if (result?.ok !== true) throw new Error('思い出を消せたか確かめられなかったよ。もう一度試してね。');
  }
  catch (error) {
    // 削除の返事だけ失われた再試行も完了できる。他のエラーでは選択を消さない。
    if (!(error instanceof ApiError && error.code === 'MISSING')) throw error;
  }
  // 交互に書いた古い記録も含めて、その旅の端末コピーだけを消す。
  if (device.clear) { await device.clear(); return; }
  const draft = await device.load();
  await device.save(emptyDraft());
  await device.discard(draft.items);
}
