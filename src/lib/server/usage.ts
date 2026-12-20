import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { supabase } from "./clients";
import { logError } from "./log";

// 100万トークンあたりのドル（2026-10 時点の公開価格）。キャッシュ書き込みは5分が1.25倍、1時間が2倍。
// キャッシュ読み込みの倍率はモデルで違う（Opus 5.5・Sonnet 5.5 は0.05倍、ほかは0.1倍）。
// Haiku 5.5 は10万トークンまでの値段（それを超える呼び出しはしない）。
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.05 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.05 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.1 },
};
const FALLBACK_PRICE = PRICES["claude-opus-5-5"];

type Usage = Anthropic.Messages.Usage | Anthropic.Beta.Messages.BetaUsage;

// AIを1回呼んだ使用量と費用を記録する。記録に失敗しても振り返りは止めない。
export async function logUsage(
  kind: "chat" | "prep" | "trip_card" | "owner_note" | "book_summary" | "talk" | "insight",
  response: { model: string; usage: Usage },
  ids: { memoryId?: string; ownerId?: string },
) {
  try {
    const u = response.usage;
    const write5m = u.cache_creation?.ephemeral_5m_input_tokens ?? 0;
    const write1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
    // cache_creation の内訳がない応答は、書き込み全体を5分扱いにする
    const writeOther = Math.max(0, (u.cache_creation_input_tokens ?? 0) - write5m - write1h);
    const read = u.cache_read_input_tokens ?? 0;
    const price = PRICES[response.model] ?? FALLBACK_PRICE;
    const cost =
      (u.input_tokens * price.input +
        u.output_tokens * price.output +
        read * price.input * price.cacheRead +
        (write5m + writeOther) * price.input * 1.25 +
        write1h * price.input * 2) /
      1_000_000;
    const { error } = await supabase.from("ai_usage").insert({
      memory_id: ids.memoryId ?? null,
      owner_id: ids.ownerId ?? null,
      kind,
      model: response.model,
      input_tokens: u.input_tokens,
      output_tokens: u.output_tokens,
      cache_read_tokens: read,
      cache_write_5m_tokens: write5m + writeOther,
      cache_write_1h_tokens: write1h,
      cost_usd: Number(cost.toFixed(6)),
    });
    if (error) throw error;
  } catch (error) {
    logError("usage log failed", error);
  }
}
