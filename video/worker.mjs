// 思い出動画の書き出し係（家のPCで動かすとき）。render_jobs の queued を1件ずつ取り出し、書き出して dishes に保存する。
// 実行：npm run worker（ずっと見張る）／ npm run worker -- --once（1件だけ）。鍵はリポジトリ直下の .env.local から読む（コードに書かない）。
// 書き出す場所：RENDER_TARGET=local（このPCのRemotion）／ lambda（AWS Lambda。lambda.mjs）。
// 販売用には、AWSの中の係（dispatcher.mjs・1分ごと）が同じ注文を処理する。注文の中身は jobs.mjs（両方で同じ）。
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { createClient } from "@supabase/supabase-js";
import { createJobs } from "./jobs.mjs";
import { renderOnLambda } from "./lambda.mjs";

const TARGET = process.env.RENDER_TARGET ?? "local";
const POLL_MS = 10_000;

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("SUPABASE_URL と SUPABASE_SERVICE_ROLE_KEY がありません（.env.local を確かめてください）");
  process.exit(1);
}
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const here = path.dirname(fileURLToPath(import.meta.url));
const log = (...a) => console.log(new Date().toLocaleTimeString("ja-JP"), ...a);

let serveUrl = null;
async function getServeUrl() {
  if (!serveUrl) {
    log("動画の型を組み立てています…");
    serveUrl = await bundle({ entryPoint: path.join(here, "src/index.ts"), publicDir: path.join(here, "public") });
  }
  return serveUrl;
}

const progressLog = () => {
  let last = -1;
  return (p) => {
    if (p !== last) {
      last = p;
      log(`  書き出し ${p}%`);
    }
  };
};

async function renderLocal(props, { onProgress } = {}) {
  const url = await getServeUrl();
  const composition = await selectComposition({ serveUrl: url, id: "Dish", inputProps: props });
  const dir = mkdtempSync(path.join(os.tmpdir(), "remori-dish-"));
  const outFile = path.join(dir, "dish.mp4");
  const onP = progressLog();
  try {
    await renderMedia({
      composition,
      serveUrl: url,
      codec: "h264",
      crf: 27, // スマホで見る大きさ（40秒で十数MB）。画質と重さのつり合い
      outputLocation: outFile,
      inputProps: props,
      // 本人が撮った動画の音を入れる（2026-10-15）。写真だけの旅は無音の音声トラックになる
      muted: false,
      imageFormat: "jpeg",
      timeoutInMilliseconds: 120_000,
      onProgress: ({ progress }) => { onP(Math.floor(progress * 10) * 10); onProgress?.(progress); },
    });
    return readFileSync(outFile);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function render(props, options) {
  if (TARGET === "lambda") return (await renderOnLambda(props, options)).buffer;
  return renderLocal(props, options);
}

const { processOne } = createJobs({ supabase, render, log });

const once = process.argv.includes("--once");
log(`書き出し係を始めます（${TARGET}${once ? "・1件だけ" : `・${POLL_MS / 1000}秒ごとに見張る`}）`);
for (;;) {
  let worked = false;
  try {
    worked = await processOne();
  } catch (e) {
    log("注文を見られませんでした：", e?.message ?? e);
  }
  if (once && worked) break;
  if (once && !worked) {
    log("書き出す注文はありません");
    break;
  }
  if (!worked) await new Promise((r) => setTimeout(r, POLL_MS));
}
