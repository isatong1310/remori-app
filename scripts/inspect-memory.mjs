// 思い出1つ分の状態（段階・献立・書き出し注文）を表示する。
// 実行: node --env-file=.env.local scripts/inspect-memory.mjs <pageId>
import { createClient } from "@supabase/supabase-js";

const pageId = process.argv[2];
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const { data: memory, error } = await supabase.from("memories").select("id, title, status").eq("page_id", pageId).single();
if (error) {
  console.error(error.message);
  process.exit(1);
}
console.log(`「${memory.title}」 status: ${memory.status}`);

const { data: recipe } = await supabase.from("recipes").select("plan").eq("memory_id", memory.id).maybeSingle();
console.log("recipe:", JSON.stringify(recipe?.plan ?? null, null, 1));

const { data: jobs } = await supabase.from("render_jobs").select("status, created_at").eq("memory_id", memory.id);
console.log("render_jobs:", JSON.stringify(jobs));

const { data: insights } = await supabase.from("insights").select("hypothesis, reaction, user_words").eq("memory_id", memory.id);
console.log("insights:", JSON.stringify(insights, null, 1));
