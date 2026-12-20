// AWSの中の書き出し係（2026-10-17 Claude）。家のPCがついていなくても、動画ができるようにする。
// EventBridge Scheduler が1分ごとに呼ぶ → render_jobs の queued を、時間の許すかぎり1件ずつ Remotion Lambda で書き出して dishes に保存する。
// 1つの関数（esbuildで1ファイルにまとめる）。作り方・置き方は scripts ではなく deploy-dispatcher.mjs。
// 鍵：SUPABASE_URL・SUPABASE_SERVICE_ROLE_KEY は関数の環境変数（AWSの中で暗号化して保管）。AWSの権限は関数の役割（remori-render-dispatcher-role）。
import { createClient } from "@supabase/supabase-js";
import { createMediaStorage } from "../src/lib/server/media-storage.mjs";
import { createJobs } from "./jobs.mjs";
import { renderOnLambda } from "./lambda.mjs";
import { createSweep } from "./sweep.mjs";

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const storage = createMediaStorage({ legacy: supabase.storage });
const log = (...a) => console.log(...a);
const jobs = createJobs({ supabase, storage, log, render: async (props, options) => (await renderOnLambda(props, options)).buffer });
const sweep = createSweep({ supabase, storage, log });

// 次の1件を始めるのに残しておく時間（書き出しは長くても数分）
const RESERVE_MS = 6 * 60 * 1000;

export async function handler(event, context) {
  // 確かめるとき（deploy-dispatcher.mjs --check）：注文を使わず、書き出して保存できるかだけを見る。保存した確認用の動画はすぐ消す
  if (event?.check?.memoryId) {
    const started = Date.now();
    const out = await renderOnLambda(await jobs.buildProps(event.check.memoryId));
    const path = `_lambda-check/${Date.now()}.mp4`;
    const { error } = await storage.from("dishes").upload(path, out.buffer, { contentType: "video/mp4", upsert: true });
    if (error) throw new Error(`保存に失敗：${error.message}`);
    await storage.from("dishes").remove([path]);
    return { ok: true, bytes: out.buffer.length, seconds: Math.round((Date.now() - started) / 1000), costsUsd: out.costsUsd };
  }

  // 10分に1回、後片づけ（消した旅の残り・送信の残り・注文のない旅・古い鍵。sweep.mjs）。失敗しても書き出しは続ける
  if (new Date().getUTCMinutes() % 10 === 3) {
    await sweep.run().catch((e) => log("後片づけに失敗：", String(e?.message ?? e).slice(0, 200)));
  }

  let processed = 0;
  while (context.getRemainingTimeInMillis() > RESERVE_MS) {
    const worked = await jobs.processOne();
    if (!worked) break;
    processed++;
  }
  return { processed };
}
