// 変化の見つけ方（決まった計算・AIを使わない）。設計は docs/inner-design/kizuki.md。
// 本人がたとえ話で選んで持っていった問いに、次の出来事の振り返りで答える。同じ形の問いへの答えが前とちがえば、それが変化の候補。
// 候補はREMORIの仮説で、本人が確かめたことではない（見せるときは「〜なのかも」の形で）。
// 答えの中身（本の中で話した言葉）は使わない。使うのは、問いの言葉（たとえ話で本人が選んだもの）と、どちら寄りだったかだけ。
// DBにもAIにもふれないので server-only を付けない（テストから直接読む）。

import type { Leaning } from "./shapes";

export type CarriedRecord = {
  id: string; // 問いの行（変化の候補の鍵に使う）
  shape: string; // その問いを作ったたとえ話の形
  sides: [string, string];
  pairOrder: "same" | "reversed" | null; // 2つの言葉が、形の「重なりやすい2つ」と同じ順か逆か（分からない・本人が書きかえた問いは null）
  leaning: Leaning | null; // まだ答えていなければ null
  answeredAt: string | null;
  eventTitle: string | null; // 答えた出来事の名前
};

// key：本人の答え（合ってる・ちょっと違う・違う）を結びつける鍵。問いの行で作る（答えの保存をやり直しても変わらない）。新しい答え・新しいたとえ話が増えると、別の候補（別の鍵）になる
export type Change = { kind: "shift" | "steady" | "repeat"; shape: string; text: string; key: string };

const side = (r: CarriedRecord) => (r.leaning === "a" ? r.sides[0] : r.leaning === "b" ? r.sides[1] : null);

// 答えを、形の「重なりやすい2つ」のどちら側か（0・1）か「どっちも」に置きかえる。
// 問いは毎回本人の言葉で作るので、A・Bの並び（a/b）のままでは比べられない（10/22 Codexの見直し③）
function pairSide(r: CarriedRecord): 0 | 1 | "both" | null {
  if (!r.pairOrder) return null; // 形との対応が分からない問い（本人が書きかえた問いなど）は、「どっちも」でもくらべない
  if (r.leaning === "both") return "both";
  if (r.leaning !== "a" && r.leaning !== "b") return null;
  const first = r.leaning === "a";
  return (r.pairOrder === "same") === first ? 0 : 1;
}

// 形ごとに、答えた順に並べて比べる。ちがう形どうしは比べない（問いがちがうと答えも比べられない）。
// records は古い順。形との対応が分からない問い（本人が書きかえた問いなど）は、くらべない
export function findChanges(records: CarriedRecord[]): Change[] {
  const byShape = new Map<string, CarriedRecord[]>();
  for (const r of records) byShape.set(r.shape, [...(byShape.get(r.shape) ?? []), r]);
  const shifts: Change[] = [];
  const steadies: Change[] = [];
  const repeats: Change[] = [];
  for (const [shape, list] of byShape) {
    const answered = list
      .filter((r) => r.answeredAt && pairSide(r) !== null)
      .sort((x, y) => (x.answeredAt ?? "").localeCompare(y.answeredAt ?? ""));
    const [prev, last] = answered.slice(-2);
    if (prev && last) {
      const from = side(prev);
      const to = side(last);
      if (pairSide(prev) !== pairSide(last)) {
        const fromText = from ? `「${from}」寄り` : "どっちも";
        const toText = to ? `「${to}」寄り` : "どっちも";
        shifts.push({ kind: "shift", shape, key: `shift:${shape}:${prev.id}:${last.id}`, text: `前は${fromText}だったけど、${last.eventTitle ? `「${last.eventTitle}」では` : "この前は"}${toText}なのかも` });
      } else if (from) {
        steadies.push({ kind: "steady", shape, key: `steady:${shape}:${prev.id}:${last.id}`, text: `何度聞いても「${from}」を選んでいるのかも` });
      }
    }
    // 同じ形のたとえ話を2回以上した：くり返し考えていること（言葉は、いちばん新しい問いの本人の言葉）
    if (list.length >= 2) {
      const latest = list[list.length - 1];
      repeats.push({ kind: "repeat", shape, key: `repeat:${shape}:${latest.id}`, text: `「${latest.sides[0]}」と「${latest.sides[1]}」のあいだで、くり返し考えているのかも` });
    }
  }
  return [...shifts, ...steadies, ...repeats];
}
