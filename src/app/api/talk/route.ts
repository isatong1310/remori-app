import { checkedReply } from "@/lib/server/cooking/reply-check";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { anthropic, MODEL } from "@/lib/server/clients";
import { logUsage } from "@/lib/server/usage";
import { jsonError, parseBody } from "@/lib/server/api";
import { currentUser } from "@/lib/server/auth";
import { openedFromRemori } from "@/lib/server/remori";
import { pendingToolUses } from "@/lib/server/cooking/history";
import { createLineFilter, exactSentence } from "@/lib/server/cooking/signals";
import { ownWords } from "@/lib/server/cooking/turn";
import { TALK_PERSONA } from "@/lib/server/kizuki/persona";
import { seedText } from "@/lib/server/kizuki/shapes";
import { loadHypothesisNote } from "@/lib/server/cooking/hypothesis-note";
import { hypothesisContext } from "@/lib/server/cooking/memory-layers";
import { ACCEPT_TEXT, acceptStep, checkOffer, checkOwnQuestion, CLOSINGS, MAX_USER_TURNS, stepForReply, stepGuide, STEPS, type Offer, type Step } from "@/lib/server/kizuki/steps";
import { NextStepInput, OfferInput, TALK_TOOLS } from "@/lib/server/kizuki/tools";
import { CONTINUE_PREFIX, finishTalk, loadEvents, loadTalk, REDO_PREFIX, saveTalk, startTalk, talkItems, talkLines, talkStatus, type Talk, type TalkState } from "@/lib/server/kizuki/talk";
import { acquireLock, releaseLock } from "@/lib/server/locks";
import { AI_LIMIT_MESSAGES, aiLimitReached } from "@/lib/server/limits";
import { logError } from "@/lib/server/log";

// REMORIの底で話す「たとえ話」（気づきと変化の仕組み・docs/inner-design/kizuki.md）。
// REMORIの底にタッチしたあと30分だけ（Authorization: Bearer と X-Remori-Open。ホームと同じ）。
// GET：いま話せるか・途中の会話。POST：start（さそい）→ accept / decline → message（返事は1行1JSONで流す）→ carry（問いを持っていくか）。
// 流す行：{t:"text"} {t:"step"} {t:"offer"} {t:"closing"} {t:"error"} {t:"done"}
export const maxDuration = 120;

const TalkRequest = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("start") }),
  z.object({ kind: z.literal("accept"), talkId: z.uuid() }),
  z.object({ kind: z.literal("decline"), talkId: z.uuid() }),
  // clientId：アプリが発言ごとにつける送信ID。通信が切れて送り直しても、同じ発言を2回保存しない（10/22 Codexの通しの確認①）
  z.object({ kind: z.literal("message"), talkId: z.uuid(), text: z.string().trim().min(1).max(1000), clientId: z.uuid().optional() }),
  z.object({ kind: z.literal("carry"), talkId: z.uuid(), choice: z.enum(["keep", "rewrite", "skip"]), text: z.string().trim().max(200).optional() }),
]);

const NO_STORE = { "Cache-Control": "private, no-store" };
const BUSY = "REMORIが、前のお話の返事を考えているよ。少し待ってから送ってね";

async function gate() {
  const user = await currentUser();
  if (!user) return jsonError(401, "先にログインしてね", "SIGNED_OUT");
  if (!(await openedFromRemori())) return jsonError(403, "ぼくの底に、もう一度タッチしてね。", "NOT_OPENED");
  return user;
}

export async function GET() {
  const user = await gate();
  if (user instanceof Response) return user;
  const next = await talkStatus(user.id);
  const talk = next.state === "active" ? await loadTalk(user.id, next.talkId) : null;
  const tripCount = talk ? (await loadEvents(user.id)).length : 0;
  return Response.json({ ...next, phase: talk?.phase ?? null, items: talk ? talkItems(talk, tripCount) : [] }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const user = await gate();
  if (user instanceof Response) return user;
  const ownerId = user.id;
  const parsed = await parseBody(request, TalkRequest);
  if (!parsed.success) return jsonError(400, "入力がおかしいみたい");
  const input = parsed.data;

  if (input.kind === "start") {
    const talk = await startTalk(ownerId);
    if (!talk) return jsonError(409, "いまは、まだここで話せないみたい。", "NOT_YET");
    return Response.json({ talkId: talk.id, phase: talk.phase, items: talkItems(talk) }, { headers: NO_STORE });
  }

  const found = await loadTalk(ownerId, input.talkId);
  if (!found) return jsonError(404, "お話が見つからないよ", "MISSING");
  const talk: Talk = found;

  if (input.kind === "decline") {
    if (talk.phase !== "invite") return jsonError(409, "もう、お話ははじまっているよ");
    const saved = await saveTalk(talk, { phase: "declined", ended_at: new Date().toISOString() });
    if (!saved) return jsonError(409, BUSY);
    return Response.json({ phase: "declined", text: CLOSINGS.declined }, { headers: NO_STORE });
  }

  if (input.kind === "carry") {
    if (talk.phase !== "choice" || !talk.state.offer) return jsonError(409, "まだ問いができていないよ");
    let choice = input.choice;
    let own: string | null = null;
    if (choice === "rewrite") {
      const length = [...(input.text ?? "").trim()].length;
      if (length < 4 || length > 80) return jsonError(400, "4〜80字で書いてね");
      own = checkOwnQuestion(input.text ?? "");
      if (!own) choice = "skip"; // 重い言葉の問いは持っていかない（次の振り返りで聞かない）
    }
    // 同じたとえ話の鍵を取ってから読み直す。先に押された1回が終えたあとなら、問いを変えずに止める（10/22 Codexの2回目の見直し①）
    const carryLock = `talk-${talk.id}`;
    // 期限は処理の上限（maxDuration 120秒）より長く。期限切れで2つ目が入りこまない（会話の鍵と同じ・10/22 Codexの3回目の見直し①）
    const carryToken = await acquireLock(carryLock, 310_000);
    if (!carryToken) return jsonError(409, BUSY);
    try {
      const fresh = await loadTalk(ownerId, talk.id);
      if (!fresh || fresh.updated_at !== talk.updated_at || fresh.phase !== "choice") return jsonError(409, BUSY);
      const text = await finishTalk(fresh, choice, own);
      if (!text) return jsonError(409, BUSY);
      return Response.json({ phase: "done", text }, { headers: NO_STORE });
    } finally {
      await releaseLock(carryLock, carryToken);
    }
  }

  // 同じ送信IDの発言は、もう保存して返事もしてある：保存もAIの呼び出しもせず、いまの会話を返す（アプリは読み直す）
  const duplicateOf = (t: Talk) => input.kind === "message" && !!input.clientId && (t.state.clientIds ?? []).includes(input.clientId);
  if (duplicateOf(talk)) return Response.json({ duplicate: true, phase: talk.phase, items: talkItems(talk) }, { headers: NO_STORE });

  // accept・message：REMORI（AI）が返事をする
  const stepPhases: string[] = [...STEPS];
  if (input.kind === "accept" && talk.phase !== "invite") return jsonError(409, "もう、お話ははじまっているよ");
  if (input.kind === "message" && !(stepPhases.includes(talk.phase) && !(talk.phase === "choice" && talk.state.offer))) {
    return jsonError(409, "いまは、お話しするところじゃないよ");
  }

  // AIの費用の安全弁と、同じたとえ話の返事を同時に1つだけにする鍵（cooking と同じ）
  const limit = await aiLimitReached(ownerId, talk.about_memory_id ?? talk.id, "talk");
  if (limit) return jsonError(429, AI_LIMIT_MESSAGES[limit]);
  const lockName = `talk-${talk.id}`;
  const acquired = await acquireLock(lockName, 310_000);
  if (!acquired) return jsonError(409, BUSY);
  const lockToken: string = acquired;
  let streaming = false;
  try {
    // 鍵を取ってから読み直す。鍵を取るまでのあいだに、ほかの返事が書かれていたら止める（古い会話でAIを呼ばない・10/22 Codexの見直し⑤）
    const fresh = await loadTalk(ownerId, talk.id);
    if (fresh && duplicateOf(fresh)) return Response.json({ duplicate: true, phase: fresh.phase, items: talkItems(fresh) }, { headers: NO_STORE });
    if (!fresh || fresh.updated_at !== talk.updated_at) return jsonError(409, BUSY);
    return await reply(input.kind === "accept" ? ACCEPT_TEXT : input.text);
  } finally {
    if (!streaming) await releaseLock(lockName, lockToken);
  }

  async function reply(text: string): Promise<Response> {
    // この返事をどの段で考えるか（段の回数か天井をこえたら、サーバーが先へ進める）
    const current: Step = talk.phase === "invite" ? "metaphor" : (talk.phase as Step);
    const total = talk.state.total + 1;
    const turnsBefore = talk.phase === "invite" ? 0 : (talk.state.turns[current] ?? 0);
    const decided = talk.phase === "invite" ? { step: current, forced: false } : stepForReply(current, turnsBefore, total);
    const step = decided.step;
    // 天井をだいぶこえても問いができないときは、AIを呼ばずに終える
    if (total > MAX_USER_TURNS + 2) return finishWithoutOffer();

    // 会話を始めたあとに本人が否定・訂正した場合も、次の返事は最新の状態で考える。
    const memory = await loadHypothesisNote(ownerId);
    const material = seedText(talk.seed, memory ? hypothesisContext(memory) : "");
    const pending = pendingToolUses(talk.messages);
    const userMessage: Anthropic.Beta.BetaMessageParam = {
      role: "user",
      content: pending.length ? pending.map((tool) => ({ type: "tool_result" as const, tool_use_id: tool.id, content: text })) : [{ type: "text", text }],
    };
    const history: Anthropic.Beta.BetaMessageParam[] = [...talk.messages, userMessage];
    const turnsInStep = step === current ? turnsBefore : 0;
    const guide = stepGuide(step, turnsInStep, total, decided.forced);

    const encoder = new TextEncoder();
    let disconnected = false;
    const body = new ReadableStream({
      cancel() {
        disconnected = true;
      },
      async start(controller) {
        const send = (event: Record<string, unknown>) => {
          if (disconnected) return;
          try {
            controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
          } catch {
            disconnected = true;
          }
        };
        // CloudFrontが「返事なし」で切らないように、10秒ごとに空の行（cooking と同じ）
        const keepAlive = setInterval(() => {
          if (disconnected) return;
          try {
            controller.enqueue(encoder.encode("\n"));
          } catch {
            disconnected = true;
          }
        }, 10_000);
        try {
          const call = async (messages: Anthropic.Beta.BetaMessageParam[], note: string) => {
            let shown = "";
            const filter = createLineFilter((t) => {
              shown += t;
              send({ t: "text", v: t });
            });
            const message = await checkedReply(async (repair) => {
              const stream = anthropic.beta.messages.stream({
                model: MODEL,
                max_tokens: 8000,
                betas: ["server-side-fallback-2026-07-01"],
                fallbacks: "default",
                output_config: { effort: "medium" },
                cache_control: { type: "ephemeral" },
                system: [
                  { type: "text", text: TALK_PERSONA },
                  { type: "text", text: material, cache_control: { type: "ephemeral", ttl: "1h" } },
                ],
                tools: TALK_TOOLS,
                messages: [...messages, { role: "system", content: [note, repair].filter(Boolean).join("\n") }],
              });
              let message: Anthropic.Beta.BetaMessage;
              try {
                message = await stream.finalMessage();
              } catch (callError) {
                // 途中で切れた呼び出しも、費用の上限（1分・1日・この旅の回数）に数える。使った量は分からないので、送った文字数をトークンの目安にする（10/22 Codexの見直し⑥）
                const estimate = [...TALK_PERSONA, ...material, ...JSON.stringify(messages)].length;
                await logUsage("talk", { model: MODEL, usage: { input_tokens: estimate, output_tokens: 0 } as Anthropic.Beta.BetaUsage }, { memoryId: talk.about_memory_id ?? undefined, ownerId });
                throw callError;
              }
              await logUsage("talk", message, { memoryId: talk.about_memory_id ?? undefined, ownerId });
              return message;
            }, async () => !(await aiLimitReached(ownerId, talk.about_memory_id ?? talk.id, "talk")));
            for (const block of message.content) if (block.type === "text") filter.push(block.text);
            filter.flush();
            // 画面へ流した文字と同じ形で保存する（英語の注意書きの行は本人に見せない・cooking と同じ）
            const texts = message.content.filter((b) => b.type === "text");
            for (const block of texts) block.text = "";
            if (texts[0]) texts[0].text = shown;
            message.content = message.content.filter((b) => b.type !== "text" || b.text.trim());
            return { message, shown };
          };

          const endWithoutOffer = async (all: Anthropic.Beta.BetaMessageParam[], s: TalkState) => {
            const done = await saveTalk(talk, { phase: "done", state: s, messages: all, ended_at: new Date().toISOString(), outcome: { offer: null, choice: null, question: null } });
            if (!done) {
              send({ t: "error", v: BUSY });
              return;
            }
            send({ t: "closing", v: CLOSINGS.noOffer });
            send({ t: "step", phase: "done" });
          };

          let first = await call(history, guide);
          // 打ち切り（max_tokens）は、道具の入力が途中で切れていることがあるので保存しない（送り直してもらう）
          if (first.message.stop_reason === "refusal" || first.message.stop_reason === "max_tokens" || first.message.content.length === 0) {
            send({ t: "error", v: "ごめんね、うまく考えられなかった。別の言い方で教えてくれる？" });
            return;
          }
          const messages = [...history, { role: "assistant" as const, content: first.message.content }];
          const state: TalkState = {
            ...talk.state,
            total,
            turns: { ...talk.state.turns, [current]: turnsBefore + 1 },
            heard: [...talk.state.heard],
            ...(input.kind === "message" && input.clientId ? { clientIds: [...(talk.state.clientIds ?? []), input.clientId].slice(-20) } : {}),
          };
          if (step === "metaphor" && !state.firstLine && first.shown.trim()) state.firstLine = first.shown.trim().slice(0, 60);
          let phase: Step = step;

          // 段を進める（next_step）。本人の一言は、本人の発言とそのまま照合できたものだけ残す
          // 問いの言葉の確かめには、この返事より前の発言だけを使う（REMORIがこの返事で書いた言葉を、会話に出た言葉として数えない）
          const lines = talkLines(history);
          const own = ownWords(lines.own);
          for (const block of first.message.content) {
            if (block.type !== "tool_use" || block.name !== "next_step") continue;
            const next = NextStepInput.safeParse(block.input);
            if (!next.success) continue;
            const accepted = acceptStep(phase, next.data.to);
            if (!accepted) continue;
            const words = next.data.heard ? exactSentence(next.data.heard, own) : null;
            if (words) state.heard.push({ step: phase, words });
            phase = accepted;
          }

          // next_stepは内部処理。言葉のない返事で入力を戻さず、同じ発言への返事まで続ける。
          if (!first.shown.trim() && !first.message.content.some(b => b.type === "tool_use" && b.name === "offer_question")) {
            const uses = first.message.content.filter(b => b.type === "tool_use");
            if (!uses.length || await aiLimitReached(ownerId, talk.about_memory_id ?? talk.id, "talk")) {
              send({ t: "error", v: "返事を続けられなかったよ。もう一度、確かめてみよう。" });
              return;
            }
            const continuation: Anthropic.Beta.BetaMessageParam = { role: "user", content: uses.map(b => ({ type: "tool_result" as const, tool_use_id: b.id, content: `${CONTINUE_PREFIX}段を進めたよ。直前の本人の発言への返事を、言葉で伝えて。本人はまだ新しく発言していない。` })) };
            const continued = await call([...messages, continuation], stepGuide(phase, 0, total, true));
            if (["refusal", "max_tokens"].includes(continued.message.stop_reason ?? "") || (!continued.shown.trim() && !continued.message.content.some(b => b.type === "tool_use" && b.name === "offer_question"))) {
              send({ t: "error", v: "返事を続けられなかったよ。もう一度、確かめてみよう。" });
              return;
            }
            messages.push(continuation, { role: "assistant", content: continued.message.content });
            first = continued;
          }

          // 問い（offer_question）を確かめる。だめなら1回だけ作り直してもらう
          const findOffer = (message: Anthropic.Beta.BetaMessage) => {
            const block = message.content.find((b) => b.type === "tool_use" && b.name === "offer_question");
            if (!block || block.type !== "tool_use") return null;
            const raw = OfferInput.safeParse(block.input);
            const all = [...lines.own, ...lines.remori];
            return raw.success ? checkOffer(raw.data, own, all) : ({ ok: false, reason: "形がちがう" } as const);
          };
          let offer: Offer | null = null;
          let checked = findOffer(first.message);
          if (checked || phase === "choice") phase = "choice";
          if (checked?.ok) offer = checked.offer;
          // 問いの段で問いが出なければ（道具を呼ばずに文だけ返したときもふくめて）、1回だけ作り直してもらう。
          // それでもだめなら、問いなしでこの返事のうちに終える（本人が話すのは天井の8回まで・10/22 Codexの見直し④）
          if (phase === "choice" && !offer) {
            const memoryKey = talk.about_memory_id ?? talk.id;
            if (state.retried || (await aiLimitReached(ownerId, memoryKey, "talk"))) return await endWithoutOffer(messages, state);
            state.retried = true;
            const reason = checked && !checked.ok ? checked.reason : "offer_question を呼んで、問いを見せる";
            const note = `${REDO_PREFIX}${reason}。発言は書かず、offer_question だけを呼ぶ。`;
            const toolUses = first.message.content.filter((b) => b.type === "tool_use");
            // 道具の呼び出しがあれば、その結果として合図を返す。なければ、合図だけの行を本人の側に置く（画面には出さない）
            const redo: Anthropic.Beta.BetaMessageParam = {
              role: "user",
              content: toolUses.length ? toolUses.map((b) => ({ type: "tool_result" as const, tool_use_id: b.id, content: note })) : [{ type: "text", text: note }],
            };
            const second = await call([...messages, redo], stepGuide("choice", 0, total, true));
            if (second.message.stop_reason !== "max_tokens" && second.message.content.length) {
              messages.push(redo, { role: "assistant", content: second.message.content });
              checked = findOffer(second.message);
              if (checked?.ok) offer = checked.offer;
            }
            if (!offer) return await endWithoutOffer(messages, state);
          }
          if (offer) state.offer = offer;
          const saved = await saveTalk(talk, { phase, state, messages });
          if (!saved) {
            send({ t: "error", v: BUSY });
            return;
          }
          // 問いのカードと段の知らせは、保存できてから送る（保存されない問いを見せない・同⑤）
          if (offer) send({ t: "offer", question: offer.question, sides: offer.sides });
          if (phase !== talk.phase) send({ t: "step", phase });
        } catch (error) {
          logError("talk failed", error);
          send({ t: "error", v: "ごめんね、うまく聞き取れなかったみたい。少ししてからもう一度送ってね" });
        } finally {
          clearInterval(keepAlive);
          await releaseLock(lockName, lockToken);
          send({ t: "done" });
          if (!disconnected) controller.close();
        }
      },
    });
    streaming = true;
    return new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8" } });
  }

  async function finishWithoutOffer(): Promise<Response> {
    const done = await saveTalk(talk, { phase: "done", ended_at: new Date().toISOString(), outcome: { offer: null, choice: null, question: null } });
    if (!done) return jsonError(409, BUSY);
    return Response.json({ phase: "done", text: CLOSINGS.noOffer }, { headers: NO_STORE });
  }
}
