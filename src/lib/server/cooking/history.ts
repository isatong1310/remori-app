import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { supabase } from "../clients";
import type { ChatItem } from "@/lib/chat";
import { stripKeepMarks, WRAP_LABEL, WRAP_TEXT } from "./turn";

// 会話ログ（Claude APIのメッセージ形式のまま保存）と、画面表示用への変換。

export const START_TEXT = "【開始】ユーザーがREMORIにさわって、振り返りをはじめました。";
// 以前の開始合図も本人の発言にはしない。記録済みの会話は書き換えない。
const LEGACY_START_TEXT = "【開始】ユーザーが本のページにタッチして、振り返りをはじめました。";
export const isStartText = (text: string) => text === START_TEXT || text === LEGACY_START_TEXT;
export const REACTION_PREFIX = "【反応】";

type Row = { role: "user" | "assistant"; content: Anthropic.Beta.BetaMessageParam["content"] };

export type { ChatItem };

export async function loadHistory(memoryId: string): Promise<Anthropic.Beta.BetaMessageParam[]> {
  const { data, error } = await supabase
    .from("conversation_messages")
    .select("role, content")
    .eq("memory_id", memoryId)
    .order("id", { ascending: true });
  if (error) throw error;
  return (data as Row[]).map((r) => ({ role: r.role, content: r.content }));
}

export async function appendMessage(memoryId: string, message: Anthropic.Beta.BetaMessageParam) {
  const { error } = await supabase
    .from("conversation_messages")
    .insert({ memory_id: memoryId, role: message.role, content: message.content });
  if (error) throw error;
}

// 最後のアシスタント発言で、まだ結果を返していない道具の呼び出し（＝本人の反応待ち）。
export function pendingToolUses(history: Anthropic.Beta.BetaMessageParam[]) {
  const last = history.at(-1);
  if (!last || last.role !== "assistant" || typeof last.content === "string") return [];
  return last.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
}

function blockText(content: Anthropic.Beta.BetaMessageParam["content"]): string[] {
  if (typeof content === "string") return [content];
  const texts: string[] = [];
  for (const block of content) {
    if (block.type === "text") texts.push(block.text);
    if (block.type === "tool_result" && typeof block.content === "string") texts.push(block.content);
  }
  return texts;
}

export async function chatItems(memoryId: string): Promise<ChatItem[]> {
  const [history, insightsResult] = await Promise.all([
    loadHistory(memoryId),
    supabase
      .from("insights")
      .select("id, hypothesis, reaction")
      .eq("memory_id", memoryId)
      .order("created_at", { ascending: true }),
  ]);
  if (insightsResult.error) throw insightsResult.error;
  const insights = [...insightsResult.data];

  const items: ChatItem[] = [];
  for (const message of history) {
    if (message.role === "user") {
      for (const text of blockText(message.content)) {
        if (isStartText(text)) continue;
        if (text === WRAP_TEXT) { items.push({ kind: "me", text: WRAP_LABEL }); continue; }
        items.push({ kind: "me", text: text.replace(REACTION_PREFIX, "") });
      }
      continue;
    }
    const text = stripKeepMarks(blockText(message.content).join("")).trim();
    if (text) items.push({ kind: "memoreat", text });
    if (typeof message.content !== "string") {
      for (const block of message.content) {
        if (block.type === "tool_use" && block.name === "propose_insight") {
          const insight = insights.shift();
          if (!insight) continue;
          const [label, sentence, inner] = insight.hypothesis.split("｜");
          items.push({ kind: "insight", id: insight.id, label, sentence, inner, reaction: insight.reaction });
        }
      }
    }
  }
  return items;
}
