// .env.local の鍵で Supabase と Claude API に接続できるか確認する。
// 実行: node --env-file=.env.local scripts/check-env.mjs
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";

const required = ["ANTHROPIC_API_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_PUBLISHABLE_KEY"];
const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  console.log(`NG: 値が空です → ${missing.join(", ")}`);
  process.exit(1);
}

let ok = true;

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const tables = ["owners", "books", "pages", "memories", "media", "conversation_messages", "insights", "recipes", "render_jobs", "revisits"];
for (const table of tables) {
  const { error } = await supabase.from(table).select("*", { count: "exact", head: true });
  if (error) {
    ok = false;
    console.log(`NG: テーブル ${table} → ${error.message}`);
  }
}
const { data: buckets, error: bucketError } = await supabase.storage.listBuckets();
if (bucketError) {
  ok = false;
  console.log(`NG: Storage → ${bucketError.message}`);
} else {
  for (const name of ["media", "dishes"]) {
    if (!buckets.some((b) => b.name === name)) {
      ok = false;
      console.log(`NG: バケット ${name} がありません`);
    }
  }
}
if (ok) console.log(`OK: Supabase（テーブル${tables.length}個・バケット2個）`);

// ログイン用の鍵（publishable key）が、このプロジェクトのものとして通るか。
const authSettings = await fetch(`${process.env.SUPABASE_URL}/auth/v1/settings`, {
  headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY },
});
if (authSettings.ok) {
  console.log("OK: Supabase Auth（ログイン用の鍵）");
} else {
  ok = false;
  console.log(`NG: Supabase Auth → 鍵が通りません（HTTP ${authSettings.status}）`);
}

try {
  const anthropic = new Anthropic();
  const response = await anthropic.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 512,
    output_config: { effort: "low" },
    messages: [{ role: "user", content: "「接続OK」とだけ返してください。" }],
  });
  const text = response.content.find((b) => b.type === "text")?.text ?? "";
  console.log(`OK: Claude API（返答: ${text.trim()}）`);
} catch (error) {
  ok = false;
  if (error instanceof Anthropic.AuthenticationError) {
    console.log("NG: Claude API → 鍵が無効です");
  } else if (error instanceof Anthropic.APIError) {
    console.log(`NG: Claude API → ${error.status} ${error.message}`);
  } else {
    throw error;
  }
}

process.exit(ok ? 0 : 1);
