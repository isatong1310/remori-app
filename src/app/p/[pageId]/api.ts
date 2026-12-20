// ブラウザからサーバーAPIを呼ぶための小さなヘルパー。

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function callApi<T = unknown>(
  url: string,
  method: "POST" | "PATCH" | "DELETE",
  body: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    // 電波がないなど、サーバーまで届かなかったとき（画面26の言葉）
    throw new ApiError("つながりが、少し途切れたみたい。電波のあるところで、もう一度試してみよう。", 0);
  }
  const data = await response.json().catch(() => null);
  if (!data || typeof data !== "object") throw new ApiError("うまくいかなかったみたい。もう一度、試してみよう。", response.status);
  if (!response.ok) throw new ApiError(data.error ?? "うまくいかなかったみたい。もう一度、試してみよう。", response.status);
  return data as T;
}
