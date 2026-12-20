import { mediaStorage } from "../storage";
import "server-only";
import { registeredBook, saveMaterialBook } from "./material-store";
import { z } from "zod";
import { supabase } from "../clients";
import { logUsage } from "../usage";
import { listMedia, signedViewUrls, type MediaRow, type MemoryRow } from "../memories";
import { COMPANION_LABELS, tripDays } from "@/lib/trip";
import type { PrepProgress } from "./prep-progress";
import { readMedia, type MediaReading } from "./reading";
import { addReading } from "./material-reading";

// 写真を見る：写真を一度だけAIに見せて、場面メモ・重複・聞きどころを作る。
// 会話中はこのメモ（文字）を使い、毎回写真を送らないことで費用を抑える。

const PrepSchema = z.object({
  materials_version: z.literal(1).optional(),
  summary: z.string().describe("思い出全体の流れを2〜4文で"),
  items: z.array(
    z.object({
      sure: z.boolean().optional(),
      index: z.number().int().describe("写真の番号"),
      scene: z.string().describe("何が写っているかを1文で"),
      people: z.string().describe("写っている人の人数や様子。いなければ「なし」"),
      mood: z.string().describe("場面の雰囲気を短く"),
      ask: z.string().describe("本人に聞くと面白そうな点を1つ"),
      duplicate_of: z.number().int().nullable().describe("ほぼ同じ写真があればその番号。なければnull"),
      importance: z.number().int().describe("思い出として大事そうな度合い 1〜5"),
    }),
  ),
  unknowns: z.array(z.string()).describe("写真からは分からない、本人に聞くべきこと（3〜6個）"),
  highlights: z.array(z.number().int()).describe("特に印象的な写真の番号（1〜5個）"),
});

export type Prep = z.infer<typeof PrepSchema>;

const prepPath = (memoryId: string) => `${memoryId}/_prep.json`;

export async function loadPrep(memoryId: string): Promise<Prep | null> {
  const { data, error } = await mediaStorage.from("media").download(prepPath(memoryId));
  if (error) throw error;
  if (!data) return null;
  const parsed = PrepSchema.safeParse(await data.text().then((text) => JSON.parse(text)).catch(() => null));
  return parsed.success ? parsed.data : null;
}

function mediaLine(index: number, m: MediaRow): string {
  const when = m.taken_at
    ? `${new Date(m.taken_at).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "short", timeStyle: "short" })} 日本時間換算・現地時刻不明`
    : "撮影日時不明";
  if (m.kind === "video") return `動画${index}（${Math.round(m.duration_sec ?? 0)}秒・${when}）`;
  return `写真${index}（${when}）`;
}

// 読めた事実だけから従来のメモ形式を作る。失敗した素材の中身は推測しない。
export function prepFromReading(media: MediaRow[], reading: MediaReading): Prep {
  const items = media.map((m, i) => {
    const clip = reading.clips[m.id], photo = reading.photos[m.id];
    const sure = m.kind === "video" ? clip?.sure === true : photo?.sure === true;
    const scene = sure ? (clip?.summary ?? photo?.what ?? "") : "";
    return { index: i + 1, sure, scene,
      people: sure && photo && photo.people !== null ? String(photo.people) + "人" : "分からない",
      mood: "", ask: "", duplicate_of: null,
      importance: sure ? Math.max(1, Math.min(5, photo?.energy ?? Math.max(1, ...(clip?.moments ?? []).filter(m => m.sure).map(m => m.energy)))) : 1 };
  });
  return { materials_version: 1, summary: items.filter(i => i.sure).map(i => i.scene).join("。"), items,
    unknowns: items.filter(i => !i.sure).map(i => String(i.index) + "番の中身は読み取れなかった。本人に見えている場面から教えてもらう"),
    highlights: items.filter(i => i.sure && i.importance >= 4).map(i => i.index) };
}

export async function runPrep(memory: MemoryRow, onProgress?: (progress: PrepProgress) => void): Promise<Prep> {
  const media = await listMedia(memory.id);
  const photos = media.filter(item => item.kind === "photo");
  onProgress?.({ completed: 0, total: photos.length, current: null });
  const urls = await signedViewUrls(media.map(m => m.storage_path));
  const reading = await readMedia(media.map(m => ({ id: m.id, kind: m.kind, url: urls.get(m.storage_path) ?? "", durationSec: m.duration_sec ?? undefined })));
  const usage = reading.metrics;
  if (usage.model && usage.inputTokens !== undefined && usage.outputTokens !== undefined) {
    await logUsage("prep", { model: usage.model, usage: {
      input_tokens: usage.inputTokens, output_tokens: usage.outputTokens,
      cache_creation_input_tokens: 0, cache_read_input_tokens: 0,
    } as Parameters<typeof logUsage>[1]["usage"] }, { memoryId: memory.id, ownerId: memory.owner_id });
  }
  const prep = prepFromReading(media, reading);
  await saveMaterialBook(addReading(registeredBook(memory), reading, media));
  const updates = await Promise.all(prep.items.map(item => supabase.from("media")
    .update({ ai_note: item.sure ? item.scene : null, sort_order: item.index }).eq("id", media[item.index - 1].id)));
  for (const result of updates) if (result.error) throw result.error;
  const { error } = await mediaStorage.from("media").upload(prepPath(memory.id), JSON.stringify(prep), { contentType: "application/json", upsert: true });
  if (error) throw error;
  onProgress?.({ completed: photos.length, total: photos.length, current: null });
  return prep;
}

// 登録と確かな読み取りだけ。未知の内容や、人の関係・気持ちは作らない。
export function contextText(memory: MemoryRow, media: MediaRow[], prep: Prep): string {
  const days = memory.start_date && memory.end_date ? tripDays(memory.start_date, memory.end_date) : null;
  const lines = ["# この思い出の情報",
    `- 思い出の名前：${memory.title}`,
    `- 期間：${memory.start_date ?? "不明"}〜${memory.end_date ?? "不明"}（${days ?? "不明"}日間）`,
    `- 場所：${memory.place_name ?? "不明"}`,
    `- だれと：${memory.companions ? COMPANION_LABELS[memory.companions] : "不明"}${memory.companions_note ? `（${memory.companions_note}）` : ""}`,
    "# 写真・動画のメモ", "撮影時刻は並び順の手がかり。現地の時間帯は不明なので、朝・昼・夜や日差しを時刻から言い足さない。本人が教えた時間帯だけ話に使う。", prep.summary];
  media.forEach((m, i) => {
    const item = prep.items.find(it => it.index === i + 1);
    lines.push(`- ${mediaLine(i + 1, m)}：${item && item.sure !== false ? item.scene : "中身は読み取れなかった。見たように言わず、本人に教えてもらう"}`);
  });
  lines.push(...prep.unknowns.map(u => `- ${u}`));
  return lines.join("\n");
}
