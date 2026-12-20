import "server-only";

// エラーをログに出すときは、種類・状態・短い文だけにする。署名付きURLの鍵（?token=… など）や長い本文は出さない（10/18 Codexの見直し⑬）。
export function safeErrorText(error: unknown): string {
  const e = error as { name?: string; status?: number | string; statusCode?: number | string; code?: string; message?: string } | null;
  const message = String(e?.message ?? error ?? "")
    .replace(/(https?:\/\/[^\s?"']+)\?[^\s"']*/g, "$1?…")
    .replace(/(token|signature|sig|key|apikey|authorization)=[^&\s"']+/gi, "$1=…")
    .slice(0, 300);
  const status = e?.status ?? e?.statusCode ?? e?.code;
  return [e?.name, status, message].filter((part) => part !== undefined && part !== "").join(" ");
}

export function logError(label: string, error: unknown) {
  console.error(label, safeErrorText(error));
}
