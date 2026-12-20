import { z } from "zod";
import type { OwnerNote, TripCard } from "./server/cooking/memory-note";

// ホームへ渡してよい項目だけ。引用・会話・動画や未確認の仮説は持たせない。
export type ReflectionView = {
  tendencies: OwnerNote["tendencies"];
  changes: OwnerNote["changes"];
  trips: { id: string; title: string; startDate: string | null; text: string; reaction: "yes" | "partly"; revised: boolean }[];
};

const text = z.string().trim().min(1);
const noteSchema = z.object({
  tendencies: z.array(z.object({ text, trips: z.array(text).min(1) })),
  changes: z.array(text),
});
const selfSchema: z.ZodType<NonNullable<TripCard["confirmed_self"]>> = z.object({
  label: z.string(), sentence: z.string(), reaction: z.enum(["yes", "partly", "no"]), own_words: z.string(),
});
const rowSchema = z.object({
  memory_id: text,
  confirmed_self: selfSchema.nullable(),
  memories: z.object({ title: z.string().nullable(), start_date: z.string().nullable() }),
});

export function reflectionView(note: unknown, rows: unknown[]): ReflectionView {
  const parsedNote = noteSchema.safeParse(note);
  const trips: ReflectionView["trips"] = [];
  for (const row of rows) {
    const parsed = rowSchema.safeParse(row);
    if (!parsed.success) continue;
    const { memory_id, confirmed_self: self, memories } = parsed.data;
    if (!self || (self.reaction !== "yes" && self.reaction !== "partly")) continue;
    const ownWords = self.own_words.trim();
    const statement = ownWords || self.sentence.trim() || self.label.trim();
    if (!statement) continue;
    trips.push({
      id: memory_id, title: memories.title?.trim() || "思い出", startDate: memories.start_date,
      text: statement, reaction: self.reaction, revised: !!ownWords,
    });
  }
  trips.sort((a, b) => (a.startDate ?? "9999").localeCompare(b.startDate ?? "9999") || a.id.localeCompare(b.id));
  return { tendencies: parsedNote.success ? parsedNote.data.tendencies : [], changes: parsedNote.success ? parsedNote.data.changes : [], trips };
}
