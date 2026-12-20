import { checkedReply } from "@/lib/server/cooking/reply-check";
import { loadMaterialBook, saveMaterialBook } from "@/lib/server/cooking/material-store";
import { collectDialogue, materialTurnGuide } from "@/lib/server/cooking/material-dialogue";
import { hasInsightEvidence } from "@/lib/server/cooking/material-honesty";
import { speechToReview } from "@/lib/server/cooking/word-materials";
import { canProposeInsight, canOfferFinish, canFinishCooking, confirmedInsight, materialTurnPhase } from "@/lib/server/cooking/turn";
import { finishEdit, editContext, finishWithoutEvidence } from "@/lib/server/cooking/editing";
import Anthropic from "@anthropic-ai/sdk";
import { after } from "next/server";
import { z } from "zod";
import { anthropic, MODEL, supabase } from "@/lib/server/clients";
import { logUsage } from "@/lib/server/usage";
import { jsonError, parseBody, requireMemory } from "@/lib/server/api";
import { listMedia, type MemoryRow } from "@/lib/server/memories";
import { contextText, loadPrep, type Prep } from "@/lib/server/cooking/prep";
import { MODE_GUIDE, PERSONA } from "@/lib/server/cooking/persona";
import { layeredPastText } from "@/lib/server/cooking/layer-context";
import { catchUpMemories, rememberTrip, userUtterances } from "@/lib/server/cooking/memory-note";
import { createLineFilter, sameSaying, sentencesOf } from "@/lib/server/cooking/signals";
import { createWordReview } from "@/lib/word-review";
import { planQuality } from "@/lib/server/cooking/quality";
import { closingText, finishQuote, finishScenes, finishWords, ownWords, photoReplies, proposedInsight, talkedOn, reflectionGuide, withoutRepeats, WRAP_TEXT, KEEP_RETRY, withoutKeepRetry, needsKeepRetry, stripKeepMarks, keepMarks, keepReplies, quoteCandidates } from "@/lib/server/cooking/turn";
import { finishVisuals } from "@/lib/server/cooking/visuals";
import { sessionPlanFor, sessionPlanText } from "@/lib/server/cooking/session-plan";
import { COOKING_TOOLS, FinishCookingInput, ProposeInsightInput } from "@/lib/server/cooking/tools";
import { appendMessage, loadHistory, pendingToolUses, REACTION_PREFIX, START_TEXT } from "@/lib/server/cooking/history";
import { acquireLock, releaseLock } from "@/lib/server/locks";
import { AI_LIMIT_MESSAGES, aiLimitReached } from "@/lib/server/limits";
import { logError } from "@/lib/server/log";
import { makeInsight } from "@/lib/server/kizuki/insight";
import { carriedTurnGuide } from "@/lib/server/cooking/carried";

export const maxDuration = 120;

const ChatRequest = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("start") }),
  z.object({ kind: z.literal("message"), text: z.string().trim().min(1).max(1000) }),
  // 「そろそろ結ぶ」（本人が会話を短く終えたいとき。turn.ts の WRAP_TEXT）
  z.object({ kind: z.literal("wrap") }),
  z.object({
    kind: z.literal("reaction"),
    insightId: z.uuid(),
    reaction: z.enum(["yes", "partly", "no"]),
    words: z.string().trim().max(300).optional(),
  }),
]).and(z.object({ wordReview: z.literal(1).optional() }));

const REACTION_LABELS = { yes: "合ってる！", partly: "ちょっと違うかも", no: "違うかな" } as const;
type Send = (event: Record<string, unknown>) => void;

async function handleToolUses(memory: MemoryRow, message: Anthropic.Beta.BetaMessage, send: Send, prep: Prep, reviewWords: boolean): Promise<boolean> {
  let finished = false;
  for (const block of message.content) {
    if (block.type !== "tool_use") continue;

    if (block.name === "propose_insight") {
      const parsed = ProposeInsightInput.safeParse(block.input);
      if (!parsed.success) continue; // カードは出さず、次の本人の返信を結果として返す
      const { data, error } = await supabase
        .from("insights")
        .insert({ memory_id: memory.id, hypothesis: `${parsed.data.label}｜${parsed.data.sentence}｜${parsed.data.inner}` })
        .select("id")
        .single();
      if (error) throw error;
      send({ t: "insight", id: data.id, label: parsed.data.label, sentence: parsed.data.sentence, inner: parsed.data.inner });
    }

    if (block.name === "finish_cooking") {
      const parsed = FinishCookingInput.safeParse(block.input);
      if (!parsed.success) continue;
      const media = await listMedia(memory.id);
      const history = await loadHistory(memory.id);
      const book = prep.materials_version === 1 ? await loadMaterialBook(memory.id) : null;
      const evidenceMissing = book && !hasInsightEvidence(book);
      const said = userUtterances(history);
      // 場面の一言は、その写真に向けた本人の一文か、その写真の写真メモにある言葉だけ（turn.ts の checkCaption）
      const memos: string[] = [];
      for (const item of prep.items ?? []) memos[item.index - 1] = item.scene;
      const selected = finishScenes(parsed.data, media, photoReplies(history, memos), memos);
      if (!selected.scenes.length) continue;
      // 山場の本人の言葉と、おわりの残したい理由も、引用と伝聞を除いた本人の言葉だけと照合する（turn.ts の ownWords）
      const own = ownWords(said);
      // 理由の返事を先に確保。同じ文が山場にも選ばれたため理由が空になるのを防ぐ。
      const words = evidenceMissing ? { keep_quote: "" } : finishWords(parsed.data, "", own, keepReplies(history));
      const quote = evidenceMissing ? "" : finishQuote(parsed.data.quote, own.flatMap(sentencesOf).filter((s) => !sameSaying(s, words.keep_quote)));
      const visuals = finishVisuals(parsed.data, media, history, said, memos, selected.scenes.map((scene) => scene.media_id));
      const confirmed = confirmedInsight(history);
      // 最後の提案を本人が確かめた原文。締めのAIへ書き直しを任せない。
      const insight = { insight_label: confirmed?.label ?? "", insight_sentence: confirmed?.sentence ?? "" };
      const plan = {
        ...parsed.data, ...insight, quote, ...words, ...visuals, talked_on: talkedOn(), ...selected,
        scenes: withoutRepeats(selected.scenes, quote, words.keep_quote, new Set(visuals.touches.map((t) => t.media_id))),
        ...(book ? { materials_version: 1, insight_confirmed: !!confirmed, edit: finishEdit(book, media, { ...parsed.data, ...insight, insight_confirmed: !!confirmed, quote, ...words, ...selected, touches: visuals.touches }) } : {}),
        ...(reviewWords ? { word_review: { ...createWordReview(quote, words.keep_quote, quoteCandidates(own), speechToReview(book)),
          ...(confirmed ? { insight: { label: insight.insight_label, sentence: insight.insight_sentence } } : {}) } } : {}),
      };
      const quality = planQuality({ selectedCount: media.length, scenes: plan.scenes, keepQuote: plan.keep_quote, history });
      // 先に「話す → 結ぶ」へ進めた1回だけが、構成を保存して動画を注文する（同時に2回終わっても注文は1つ・10/18 Codexの見直し④）
      const { data: claimed, error: statusError } = await supabase
        .from("memories")
        .update({ status: "simmering", updated_at: new Date().toISOString() })
        .eq("id", memory.id)
        .eq("status", "cooking")
        .select("id");
      if (statusError) throw statusError;
      if (claimed.length > 0) {
        // 構成の保存か注文が失敗しても「結ぶ」のままにする（注文が入ったのに返事だけ失われたときに、戻して二重に注文しないため）。
        // 10分たっても注文がなければ、AWSの係の後片づけ（video/sweep.mjs）が、構成があれば注文を作り、なければ「話す」に戻す
        const { error: recipeError } = await supabase.from("recipes").upsert({ memory_id: memory.id, plan: { ...plan, quality } });
        if (recipeError) throw recipeError;
        if (!reviewWords) {
          const { error: jobError } = await supabase.from("render_jobs").insert({ memory_id: memory.id });
          if (jobError) throw jobError;
        }
      }
      send({ t: "finished" });
      finished = true;
    }
  }
  return finished;
}

// 振り返り（対話）。応答は1行1JSONで流す：{t:"text"} {t:"insight"} {t:"finished"} {t:"error"} {t:"done"}
export async function POST(request: Request, ctx: RouteContext<"/api/p/[pageId]/chat">) {
  const { pageId } = await ctx.params;
  const found = await requireMemory(pageId);
  if (found instanceof Response) return found;
  const memory: MemoryRow = found;
  if (memory.status !== "cooking") return jsonError(409, "今はお話しするところじゃないよ");

  const parsed = await parseBody(request, ChatRequest);
  if (!parsed.success) return jsonError(400, "入力がおかしいみたい");
  const input = parsed.data;

  // AIの費用の安全弁と、同じ旅の会話を同時に1つだけにする鍵（10/18 Codexの見直し②）。
  // 「この旅のあなた」への答えを保存するより前に確かめる（断ったのに答えだけ残る、をなくす）
  const limit = await aiLimitReached(memory.owner_id, memory.id, "chat");
  if (limit) return jsonError(429, AI_LIMIT_MESSAGES[limit]);
  const lockName = `chat-${memory.id}`;
  const acquired = await acquireLock(lockName, 310_000);
  if (!acquired) return jsonError(409, "REMORIが、前のお話の返事を考えているよ。少し待ってから送ってね");
  const lockToken: string = acquired;
  // 返事を流しはじめたら、鍵は流し終わりで外す。それより前に終わるときは、ここで外す
  let streaming = false;
  try {
    return await converse();
  } finally {
    if (!streaming) await releaseLock(lockName, lockToken);
  }

  async function converse(): Promise<Response> {
  const prep = await loadPrep(memory.id);
  if (!prep) return jsonError(409, "まだ写真を見終わっていないよ");
  const media = await listMedia(memory.id);
  const history = await loadHistory(memory.id);
  const pending = pendingToolUses(withoutKeepRetry(history));

  // 応答の前に途切れた同じ発言は、書込み済みの最後の発言を使って再開する。
  const inputText = input.kind === "start" ? START_TEXT : input.kind === "message" ? input.text : input.kind === "wrap" ? WRAP_TEXT
    : `${REACTION_PREFIX}${REACTION_LABELS[input.reaction]}${input.words ? `\n${input.words}` : ""}`;
  const last = withoutKeepRetry(history).at(-1);
  const lastBlocks = last && typeof last.content !== "string" ? last.content : [];
  const retry = last?.role === "user" && (typeof last.content === "string" ? last.content === inputText
    : lastBlocks.length > 0 && lastBlocks.every((block) =>
      (block.type === "text" && block.text === inputText) || (block.type === "tool_result" && block.content === inputText)));

  let userContent: Anthropic.Beta.BetaContentBlockParam[];
  if (input.kind === "start") {
    if (history.length > 0 && !(history.length === 1 && retry)) return jsonError(409, "もうお話ははじまっているよ");
    userContent = [{ type: "text", text: START_TEXT }];
  } else if (input.kind === "reaction") {
    // 古い画面への返事を、言い直した別の仮説への同意に付け替えない。
    // 応答前に途切れた再送では、記録済みの本人の返事を除いた直前の提案と照合する。
    const beforeReaction = withoutKeepRetry(history).slice(0, retry ? -1 : undefined);
    const waiting = pendingToolUses(beforeReaction).filter(tool => tool.name === "propose_insight");
    const proposal = ProposeInsightInput.safeParse(waiting.length === 1 ? waiting[0].input : null);
    const changedInsight = () => jsonError(409, "確かめる言葉が変わっているよ。最新の会話を開いて、もう一度見てね。", "INSIGHT_CHANGED");
    if (!proposal.success) return changedInsight();
    const { data: latest, error: latestError } = await supabase
      .from("insights")
      .select("id, hypothesis")
      .eq("memory_id", memory.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latestError) return jsonError(500, "うまく受け取れなかったよ。もう一度ためしてね");
    const expected = `${proposal.data.label}｜${proposal.data.sentence}｜${proposal.data.inner}`;
    if (!latest || latest.id !== input.insightId || latest.hypothesis !== expected) return changedInsight();
    const { data, error } = await supabase
      .from("insights")
      .update({ reaction: input.reaction, user_words: input.words || null })
      .eq("id", input.insightId)
      .eq("memory_id", memory.id)
      .select("id")
      .maybeSingle();
    if (error) return jsonError(500, "うまく受け取れなかったよ。もう一度ためしてね");
    if (!data) return jsonError(400, "入力がおかしいみたい");
    const text = `${REACTION_PREFIX}${REACTION_LABELS[input.reaction]}${input.words ? `\n${input.words}` : ""}`;
    userContent = pending.map((tool) => ({ type: "tool_result", tool_use_id: tool.id, content: text }));
    if (userContent.length === 0) userContent = [{ type: "text", text }];
  } else {
    if (input.kind === "wrap" && proposedInsight(history)) return jsonError(409, "もう結ぶところだよ");
    const text = input.kind === "wrap" ? WRAP_TEXT : input.text;
    userContent =
      pending.length > 0
        ? pending.map((tool) => ({ type: "tool_result", tool_use_id: tool.id, content: text }))
        : [{ type: "text", text }];
  }

  const userMessage: Anthropic.Beta.BetaMessageParam = { role: "user", content: userContent };
  if (!retry) await appendMessage(memory.id, userMessage);
  const messages: Anthropic.Beta.BetaMessageParam[] = retry ? [...history] : [...history, userMessage];
  let materialBook = prep.materials_version === 1 ? await loadMaterialBook(memory.id) : null;
  if (materialBook) {
    materialBook = collectDialogue(materialBook, messages, media.map(item => item.id));
    await saveMaterialBook(materialBook);
  }
  const materialPhase = materialTurnPhase(messages, materialBook);
  const unspokenFinish = finishWithoutEvidence(materialBook, messages.filter(m => m.role === "user").length, media);
  if (materialBook && !hasInsightEvidence(materialBook) && materialPhase.phase === "insight") materialPhase.phase = "finish";
  const guide = materialBook && materialPhase.phase === "finish" && !hasInsightEvidence(materialBook)
    ? "本人の言葉の根拠がまだ無い。追加の質問や仮説を作らず、登録と本人が選んだ素材で finish_cooking へ進む。理由・気持ちの言葉は空のままにする。"
    : materialBook && materialPhase.phase === "receive"
    ? "今回は新しい質問を足さず、本人が話した具体的な言葉を一つだけ短く受け止める。気持ちを足さず、違えば言い直せる言い方にする。"
    : reflectionGuide(messages, userUtterances(messages), media.length, materialBook);
  if (guide) messages.push({ role: "system", content: guide });

  // 振り返りが終わったら、応答を返し終えたあとで、記録カードと記憶ノートを更新する。
  let finished = false;
  after(async () => {
    if (!finished) return;
    await rememberTrip(memory);
    // 結んだ旅のたびに1回、「いまのきみ」を作る（REMORIの底で、開いたらすぐ見られる）
    await makeInsight(memory.owner_id);
  });

  const encoder = new TextEncoder();
  let disconnected = false;
  const body = new ReadableStream({
    cancel() {
      disconnected = true;
    },
    async start(controller) {
      const send: Send = (event) => {
        if (disconnected) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          // 画面が閉じられても、会話と動画構成の記録は最後まで続ける。
          disconnected = true;
        }
      };
      // 考えている間も10秒ごとに空の行を送る。間の通信の仕組み（AWSのCloudFrontは60秒）が「返事なし」として切らないように。
      // 空の行は、ウェブ（CookingStep）もアプリ（mobile/src/lib/ndjson.ts）も読み飛ばす。
      const keepAlive = setInterval(() => {
        if (disconnected) return;
        try {
          controller.enqueue(encoder.encode("\n"));
        } catch {
          disconnected = true;
        }
      }, 10_000);
      try {
        // 振り返りのはじめに、記録カードが抜けている過去の旅（前回の作成に失敗した旅など）を作り直してから話しはじめる。
        // 時間がかかることがあるので、空の行を送りはじめてから行う（CloudFrontの60秒・10/18 Codexの見直し⑦）
        // はじめの発言の送り直し（前回、補完の途中で止まった）でも、もう一度補完する。抜けがなければ数回の読み取りだけで終わる
        if (input.kind === "start") await catchUpMemories(memory.owner_id, memory.id);
        const [past, plan] = await Promise.all([layeredPastText(memory, userUtterances(history)), sessionPlanFor(memory, materialBook)]);
        const carryGuide = carriedTurnGuide(messages, plan.carry);
        if (carryGuide) messages.push({ role: "system", content: carryGuide });
        let message: Anthropic.Beta.BetaMessage;
        for (;;) {
        message = unspokenFinish ? { id: `unspoken-${memory.id}`, type: "message", role: "assistant", model: "local-materials",
          content: [{ type: "tool_use", id: `unspoken-finish-${memory.id}`, name: "finish_cooking", input: unspokenFinish }], stop_reason: "tool_use", stop_sequence: null,
        } as Anthropic.Beta.BetaMessage : await checkedReply(async (note) => {
          // 会話履歴の末尾へ運営指示を混ぜない。本人への返事と検査メモを分ける。
          const cleanMessages = withoutKeepRetry(messages);
          const turnInstructions = cleanMessages.filter(m => m.role === "system").flatMap(m => typeof m.content === "string" ? [m.content] : m.content.flatMap(b => b.type === "text" ? [b.text] : []));
          if (materialBook) turnInstructions.push(materialTurnGuide(materialBook, { ...materialPhase, openingKey: messages.filter(m => m.role === "user").length === 1 ? plan.opening?.key : undefined, connectionKey: plan.connection?.key === "revisit_callback" ? "revisit_callback" : plan.connection || plan.carry ? "connection_scene" : undefined }) + (materialPhase.phase === "finish" ? "\n\n" + editContext(materialBook, media) : ""));
          if (note) turnInstructions.push(note);
          const allowedTools = COOKING_TOOLS.filter(tool => tool.name === "propose_insight"
            ? canProposeInsight(messages, materialBook) : canOfferFinish(messages, materialBook));
          const stream = anthropic.beta.messages.stream({
            model: MODEL,
            max_tokens: 16000,
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            output_config: { effort: "medium" },
            cache_control: { type: "ephemeral" },
            system: [
              { type: "text", text: PERSONA },
              {
                type: "text",
                text: `${MODE_GUIDE[memory.mode ?? "short"]}\n\n${past}\n\n${sessionPlanText(plan)}\n\n${contextText(memory, media, prep)}`,
                cache_control: { type: "ephemeral", ttl: "1h" },
              },
              // 毎回変わる素材帳と検査結果は、固定部分の1時間キャッシュの後に置く。
              ...(turnInstructions.length ? [{ type: "text" as const, text: turnInstructions.join("\n\n") }] : []),
            ],
            // 過去の道具呼び出しを含む履歴にも定義を渡しつつ、質問中はどの道具も選べない。
            tools: allowedTools.length ? allowedTools : COOKING_TOOLS,
            ...(!allowedTools.length ? { tool_choice: { type: "none" as const } } : {}),
            messages: cleanMessages.filter(m => m.role !== "system"),
          });
          const result = await stream.finalMessage();
          await logUsage("chat", result, { memoryId: memory.id, ownerId: memory.owner_id });
          return result;
        }, async () => !(await aiLimitReached(memory.owner_id, memory.id, "chat")));
        // 回数・素材の条件は表示前にも照合する。未提供の提案ツールを返されても履歴やカードへ入れない。
        if (message.content.filter(block => block.type === "tool_use" && ["propose_insight", "finish_cooking"].includes(block.name)).length > 1) throw new Error("仮説の提示と本人の確認前の終了を同時に行おうとした");
        if (message.content.some(block => block.type === "tool_use" && block.name === "propose_insight") && !canProposeInsight(messages, materialBook)) throw new Error("提案の回数・本人の素材が揃っていない");
        if (!unspokenFinish && message.content.some(block => block.type === "tool_use" && block.name === "finish_cooking"
          && !canFinishCooking(messages, materialBook, block.input))) throw new Error("本人が確かめる段階を飛ばして終了しようとした");
        if (unspokenFinish || !needsKeepRetry(messages, { role: "assistant", content: message.content }, materialBook)) break;
        // 拒否した道具は履歴にも実行にも渡さない。回数だけを先に保存し、通信が途切れても2回を超えない。
        const rejected = { role: "assistant" as const, content: KEEP_RETRY };
        await appendMessage(memory.id, rejected);
        messages.push(rejected);
        materialPhase.phase = "question";
        materialPhase.keepDue = true;
        delete materialPhase.correctionKey;
        if (await aiLimitReached(memory.owner_id, memory.id, "chat")) throw new Error("残したい理由の聞き直し前に費用上限");
        messages.push({ role: "system", content: "まだ残したい理由の問い、または聞かない理由の記録がありません。直前の本人の返事を優先してください。理由が自発的に出ている・聞くことを拒まれた・これ以上聞く意味がない・重い話の場合は、理由を取り直さず [[keep-skip:具体的な理由]] を付けて進めます。まだ聞く意味があるときだけ、今の具体的な場面から一問聞いて [[keep]] を付け、本人の返事を待ちます。その回に道具は呼びません。回数のための質問はしないでください。" });
        }
        // 印は表示のフィルターより先に外し、記録側だけに戻す。古いアプリにも印を送らない。
        const marks = message.content.flatMap((b) => b.type === "text" ? [keepMarks(b.text)] : []).join("");
        // 英語の注意書きのような行は本人に見せない（流れる途中で行の頭を見分ける。signals.ts）
        let shown = "";
        const filter = createLineFilter((text) => { shown += text; send({ t: "text", v: text }); });
        // 応答全体の検査を通った返事だけを、既存の表示フィルターへ渡す。
        for (const block of message.content) if (block.type === "text") filter.push(stripKeepMarks(block.text));
        filter.flush();
        // 複数のtextブロックも、画面へ流した文字と同じ形で保存する。
        const textBlocks = message.content.filter((b) => b.type === "text");
        for (const block of textBlocks) block.text = "";
        if (textBlocks[0]) textBlocks[0].text = shown;
        const finish = message.content.find((b) => b.type === "tool_use" && b.name === "finish_cooking");
        const closing = FinishCookingInput.safeParse(finish?.type === "tool_use" ? finish.input : null);
        if (closing.success && message.stop_reason !== "max_tokens" && message.stop_reason !== "refusal") {
          const extra = closingText(shown, stripKeepMarks(closing.data.closing ?? ""));
          if (extra) {
            if (textBlocks[0]) textBlocks[0].text += extra;
            else message.content.unshift({ type: "text", text: extra, citations: null });
            send({ t: "text", v: extra });
          }
        }

        if (marks) message.content.push({ type: "text", text: marks, citations: null });
        message.content = message.content.filter((b) => b.type !== "text" || b.text.trim());
        if (message.stop_reason === "refusal" || message.content.length === 0) {
          send({ t: "error", v: "ごめんね、うまく考えられなかった。別の言い方で教えてくれる？" });
        } else {
          await appendMessage(memory.id, { role: "assistant", content: message.content });
          if (message.stop_reason !== "max_tokens") finished = await handleToolUses(memory, message, send, prep, input.wordReview === 1);
        }
      } catch (error) {
        logError("chat failed", error);
        send({ t: "error", v: "ごめんね、うまく返事をつくれなかった。少ししてからもう一度送ってね" });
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
}
