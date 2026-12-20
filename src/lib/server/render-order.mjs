import { createHash } from 'node:crypto';
// 確認後の注文は、送り直し・後片づけでも同じID。二重に費用を使わない。
export function reviewedRenderId(memoryId) {
  const hex = createHash('sha256').update(`render-reviewed:${memoryId}`).digest('hex');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-5${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
}
