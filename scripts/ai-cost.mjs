// AIの費用を、振り返り（旅）ごとにまとめて表示する。原価と価格の判断に使う。
// 実行: node --env-file=.env.local scripts/ai-cost.mjs [1ドルの円換算（省略時 150）]
import { createClient } from "@supabase/supabase-js";

const yenPerUsd = Number(process.argv[2] ?? 150);
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const { data, error } = await supabase
  .from("ai_usage")
  .select("memory_id, kind, cost_usd, memories(title, status)")
  .order("created_at");
if (error) throw error;

if (data.length === 0) console.log("まだ記録がありません");

const byMemory = new Map();
let notes = 0;
for (const row of data) {
  if (!row.memory_id) {
    notes += Number(row.cost_usd); // 記憶ノートは持ち主単位
    continue;
  }
  const entry = byMemory.get(row.memory_id) ?? { title: row.memories?.title ?? "(無題)", status: row.memories?.status, kinds: {}, total: 0 };
  entry.kinds[row.kind] = (entry.kinds[row.kind] ?? 0) + Number(row.cost_usd);
  entry.total += Number(row.cost_usd);
  byMemory.set(row.memory_id, entry);
}

const yen = (usd) => `${Math.round(usd * yenPerUsd)}円`;
if (data.length > 0) console.log(`1ドル=${yenPerUsd}円で換算\n`);
for (const e of byMemory.values()) {
  const parts = Object.entries(e.kinds).map(([k, v]) => `${k} ${yen(v)}`).join(" / ");
  console.log(`${e.title}（${e.status}）: ${yen(e.total)}  [${parts}]`);
}
const done = [...byMemory.values()].filter((e) => e.status === "simmering" || e.status === "served");
if (done.length > 0) {
  const avg = done.reduce((s, e) => s + e.total, 0) / done.length;
  console.log(`\n振り返りを終えた旅 ${done.length}件の平均: ${yen(avg)}／1回`);
}
if (data.length > 0) console.log(`記憶ノートの更新（合計）: ${yen(notes)}`);
