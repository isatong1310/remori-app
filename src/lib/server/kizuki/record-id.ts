import { createHash } from "node:crypto";

// 同じ持ち主の同じ記録は、鍵の期限が切れても主キーで重複を止める（UUID v8）。
export function kizukiRecordId(kind: "baseline" | "insight", ownerId: string, memoryId = "") {
  const hash = createHash("sha256").update(`remori:${kind}:${ownerId}:${memoryId}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}
