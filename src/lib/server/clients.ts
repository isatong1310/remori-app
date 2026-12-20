import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";

// 役割ごとのモデル。REMORIと話す会話は体験の中心なので Opus。裏側の整理は安いモデルで足りる。
// 記憶ノートは「本人が確かめた傾向だけ」を守る判断が要るので Sonnet。
export const MODELS = {
  chat: "claude-opus-5-5",
  prep: "claude-haiku-5-5",
  tripCard: "claude-haiku-5-5",
  ownerNote: "claude-sonnet-5-5",
  bookSummary: "claude-sonnet-5-5",
} as const;

export const MODEL = MODELS.chat;

export const anthropic = new Anthropic();

export const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
