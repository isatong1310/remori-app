import { z } from "zod";
import { jsonError, parseBody, requireMemory } from "@/lib/server/api";
import { loadPrep, runPrep } from "@/lib/server/cooking/prep";
import { acquireLock, releaseLock } from "@/lib/server/locks";
import { AI_LIMIT_MESSAGES, aiLimitReached } from "@/lib/server/limits";
import { logError } from "@/lib/server/log";
import type { PrepProgress } from '@/lib/server/cooking/prep-progress';

export const maxDuration = 120;

// 写真を見る：振り返り（会話）の前に1回だけ、写真をAIに見せてメモを作る。
// 同じ旅の準備は同時に1つだけ（10/18 Codexの見直し②）。AWSでは返事を60秒までしか待てないので、1回目が60秒をこえて切れても
// 関数は最後まで準備を続ける。アプリが自動でやり直した2回目は、AIを呼び直さずに、1回目が終わるのを待って返す。
const WAIT_MS = 45_000;

async function waitForPrep(memoryId: string) {
  const until = Date.now() + WAIT_MS;
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    if (await loadPrep(memoryId)) return true;
  }
  return false;
}

export async function POST(request: Request, ctx: RouteContext<"/api/p/[pageId]/prep">) {
  if (!(await parseBody(request, z.object({}))).success) return jsonError(400, "入力がおかしいみたい");
  const { pageId } = await ctx.params;
  const memory = await requireMemory(pageId);
  if (memory instanceof Response) return memory;
  if (memory.status !== "cooking") return jsonError(409, "今は写真を見るところじゃないよ");

  if (await loadPrep(memory.id)) return Response.json({ ok: true });
  const lockName = `prep-${memory.id}`;
  const token = await acquireLock(lockName, 310_000);
  if (!token) {
    if (await waitForPrep(memory.id)) return Response.json({ ok: true });
    return jsonError(503, "まだ写真を見ているよ。少し待ってから、もう一度開いてね");
  }
  // 旧アプリにはJSONのまま。新しいアプリには、写真メモが届いた枚数だけを送る。
  if (request.headers.get('accept')?.includes('application/x-ndjson')) {
    const encoder = new TextEncoder();
    let disconnected = false;
    const body = new ReadableStream<Uint8Array>({
      cancel() { disconnected = true; },
      async start(controller) {
        const send = (event?: object) => {
          if (disconnected) return;
          try { controller.enqueue(encoder.encode(event ? JSON.stringify(event) + '\n' : '\n')); }
          catch { disconnected = true; }
        };
        const heartbeat = setInterval(() => send(), 10_000);
        try {
          if (!(await loadPrep(memory.id))) {
            const limit = await aiLimitReached(memory.owner_id, memory.id, 'prep');
            if (limit) { send({ t: 'error', v: AI_LIMIT_MESSAGES[limit] }); return; }
            await runPrep(memory, (progress: PrepProgress) => send({ t: 'prep', ...progress }));
          }
          send({ t: 'done' });
        } catch (error) {
          logError('prep failed', error);
          send({ t: 'error', v: '写真をうまく見られなかったよ。もう一度ためしてね' });
        } finally {
          clearInterval(heartbeat);
          try { await releaseLock(lockName, token); }
          finally { if (!disconnected) controller.close(); }
        }
      },
    });
    return new Response(body, { headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' } });
  }
  try {
    if (await loadPrep(memory.id)) return Response.json({ ok: true });
    const limit = await aiLimitReached(memory.owner_id, memory.id, "prep");
    if (limit) return jsonError(429, AI_LIMIT_MESSAGES[limit]);
    await runPrep(memory);
  } catch (error) {
    logError("prep failed", error);
    return jsonError(502, "写真をうまく見られなかったよ。もう一度ためしてね");
  } finally {
    await releaseLock(lockName, token);
  }
  return Response.json({ ok: true });
}
