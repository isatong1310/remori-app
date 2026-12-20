// AWS Lambda で、本物の旅の動画を1本書き出して、手元に保存するだけの確認（DBの注文・dishes は変えない）。
// 実行：node --env-file=../.env.local lambda-check.mjs [思い出のID] [保存先] [--with-video]（IDを省略すると、いちばん新しく書き出しが済んだ旅）
import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { createMediaStorage } from "../src/lib/server/media-storage.mjs";
import { buildVideoProps } from "./plan.mjs";
import { renderOnLambda } from "./lambda.mjs";

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const storage = createMediaStorage({ legacy: supabase.storage });
const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
let memoryId = args[0];
if (!memoryId) {
  const { data, error } = await supabase.from("render_jobs").select("memory_id").eq("status", "done").order("created_at", { ascending: false }).limit(1);
  if (error) throw error;
  memoryId = data?.[0]?.memory_id;
}
if (!memoryId) throw new Error("書き出しが済んだ旅がない");

const signed = async (p) => {
  const { data, error } = await storage.from("media").createSignedUrl(p, 60 * 60 * 2);
  if (error || !data?.signedUrl) throw new Error("写真の署名付きURLを作れませんでした");
  return data.signedUrl;
};
const [{ data: recipe }, { data: memory }, { data: media }] = await Promise.all([
  supabase.from("recipes").select("plan").eq("memory_id", memoryId).maybeSingle(),
  supabase.from("memories").select("title, start_date, end_date, place_name").eq("id", memoryId).single(),
  supabase.from("media").select("id, kind, storage_path, duration_sec").eq("memory_id", memoryId),
]);
const props = await buildVideoProps({ plan: recipe.plan, memory, media }, signed);
// --with-video：構成に動画がなくても、その旅の動画（.mov を優先）を1つ場面の頭に入れる（端末の動画の形式が読めるかの確認）
if (process.argv.includes("--with-video")) {
  const video = [...media].filter((m) => m.kind === "video").sort((a, b) => Number(b.storage_path.toLowerCase().endsWith(".mov")) - Number(a.storage_path.toLowerCase().endsWith(".mov")))[0];
  if (!video) throw new Error("この旅に動画がない");
  props.scenes.unshift({ kind: "video", src: await signed(video.storage_path), caption: "", durationSec: video.duration_sec, peak: false, talked: false, motif: null });
  console.log(`動画を足した：${video.storage_path.split(".").pop()}（${video.duration_sec}秒）`);
}
console.log(`旅：${memory.title}／場面 ${props.scenes.length}（動画 ${props.scenes.filter((s) => s.kind === "video").length}）`);
const started = Date.now();
const out = await renderOnLambda(props, { onProgress: (p) => console.log(`  書き出し ${p}%`) });
const file = args[1] ?? "out/lambda-check.mp4";
writeFileSync(file, out.buffer);
console.log(`できました：${file}（${(out.buffer.length / 1e6).toFixed(1)}MB・${Math.round((Date.now() - started) / 1000)}秒・費用 ${out.costsUsd ?? "?"}ドル）`);
