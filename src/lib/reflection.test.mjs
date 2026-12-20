import test from "node:test";
import assert from "node:assert/strict";
import { reflectionView } from "./reflection.ts";

const row = (id, date, reaction, ownWords = "") => ({
  memory_id: id, memories: { title: `旅${id}`, start_date: date, owner_id: "非公開の持ち主" },
  confirmed_self: { label: "仮説の見出し", sentence: "この旅のひとこと", reaction, own_words: ownWords },
  quotes: ["本の中だけの引用"], conversation: "本の中だけの会話", video: "https://example.com/private.mp4",
});

test("合ってる・ちょっと違うだけを旅の日付順で示し、言い直しを優先する", () => {
  const view = reflectionView(null, [
    row("new", "2026-10-12", "partly", "  本人が言い直した姿  "),
    row("rejected", "2026-10-09", "no", "本人の訂正があってもホームには出さない"),
    row("old", "2026-10-10", "yes"), row("unconfirmed", "2026-10-11", null),
    row("yes-revised", null, "yes", "合ってるにも言い直しがあれば優先"),
  ]);
  assert.deepEqual(view.trips.map((trip) => [trip.id, trip.text, trip.revised]), [
    ["old", "この旅のひとこと", false], ["new", "本人が言い直した姿", true], ["yes-revised", "合ってるにも言い直しがあれば優先", true],
  ]);
  assert.doesNotMatch(JSON.stringify(view), /引用|会話|private\.mp4|owner_id|仮説の見出し/);
});

test("記憶ノートは根拠の旅名・傾向・変化だけを渡す", () => {
  const note = { tendencies: [{ text: "寄り道が多いのかも", trips: ["京都", "鎌倉"], quotes: ["引用"] }], changes: ["旅の変化"], quotes: ["引用"] };
  assert.deepEqual(reflectionView(note, []), { tendencies: [{ text: "寄り道が多いのかも", trips: ["京都", "鎌倉"] }], changes: ["旅の変化"], trips: [] });
});

test("ノートなし・壊れたカード・空のひとことでも空の画面を安全に作れる", () => {
  assert.deepEqual(reflectionView(null, [null, {}, { ...row("empty", null, "yes"), confirmed_self: { label: " ", sentence: "", reaction: "yes", own_words: "" } }]), { tendencies: [], changes: [], trips: [] });
  const partly = reflectionView(null, [row("partly", null, "partly")]).trips[0];
  assert.equal(partly.reaction, "partly");
  assert.equal(partly.revised, false);
});
