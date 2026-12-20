// 思い出動画を AWS Lambda（Remotion Lambda）で書き出す（2026-10-17 Claude）。家のPCの代わり。
// AWSの準備（10/17 済み）：役割 remotion-lambda-role、書き出しの関数、動画の型（site）を東京（ap-northeast-1）に置いた。
// 動画の型（src/）を変えたら、もう一度上げる：npx remotion lambda sites create src/index.ts --site-name=remori-video --region=ap-northeast-1
// 鍵は AWS_ACCESS_KEY_ID・AWS_SECRET_ACCESS_KEY（.env.local。AWSの中で動くときは関数の役割の権限）。
import { deleteRender, getRenderProgress, presignUrl, renderMediaOnLambda } from "@remotion/lambda/client";

export const LAMBDA = {
  region: process.env.REMOTION_REGION ?? "ap-northeast-1",
  functionName: process.env.REMOTION_FUNCTION ?? "remotion-render-4-0-532-mem3009mb-disk2048mb-600sec",
  serveUrl: process.env.REMOTION_SERVE_URL ?? "https://remotionlambda-apnortheast1-ysyn5r8chc.s3.ap-northeast-1.amazonaws.com/sites/remori-video/index.html",
};

// 2048MB・240秒の係と同時4本では、本人が撮った動画の場面を描くのが4分で終わらず、写真だけの動画になっていた（11/1 シンガポール旅行で確かめた）。
// 3009MB・600秒の係に替え、同時に描く数を12にした（同時に動かせる上限は1000本に上がった・11/1 確かめ）。環境変数 REMORI_RENDERERS で変えられる。
const RENDERERS = Number(process.env.REMORI_RENDERERS ?? 12);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 書き出して、できた動画の中身（Buffer）を返す。S3に残った分は消す（置き場所はSupabaseの dishes）。
export async function renderOnLambda(props, { onProgress } = {}) {
  const { region, functionName, serveUrl } = LAMBDA;
  const { renderId, bucketName } = await renderMediaOnLambda({
    region,
    functionName,
    serveUrl,
    composition: "Dish",
    inputProps: props,
    codec: "h264",
    crf: 27, // スマホで見る大きさ（家のPCと同じ）
    imageFormat: "jpeg",
    concurrency: RENDERERS,
    privacy: "private",
    maxRetries: 1,
    timeoutInMilliseconds: 120_000,
    downloadBehavior: { type: "play-in-browser" },
  });
  let last = -1;
  for (;;) {
    await sleep(3000);
    const progress = await getRenderProgress({ renderId, bucketName, functionName, region });
    if (progress.fatalErrorEncountered) {
      throw new Error(`Lambdaの書き出しに失敗：${progress.errors?.[0]?.message ?? "不明"}`);
    }
    const p = Math.floor((progress.overallProgress ?? 0) * 100);
    if (p !== last) {
      last = p;
      onProgress?.(p / 100);
    }
    if (progress.done) {
      const url = await presignUrl({ region, bucketName, objectKey: progress.outKey, expiresInSeconds: 600, checkIfObjectExists: true });
      const res = await fetch(url);
      if (!res.ok) throw new Error(`できた動画を取り出せない（${res.status}）`);
      const buffer = Buffer.from(await res.arrayBuffer());
      await deleteRender({ region, bucketName, renderId }).catch(() => {});
      return { buffer, costsUsd: progress.costs?.accruedSoFar ?? null, seconds: Math.round((progress.timeToFinish ?? 0) / 1000) };
    }
  }
}
