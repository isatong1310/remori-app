// 思い出動画の見た目と時間（1か所にまとめる）。元はデザイン部の見本（ドライブ03「思い出動画の見本」）とアプリのA-2。
import { continueRender, delayRender, staticFile } from "remotion";

export const COLOR = {
  background: "#FFFEFC",
  ink: "#332D2B",
  inkMuted: "#685D58",
  brandRed: "#FC1A1C", // 紐・結び・飾りだけ。文字には使わない
  deepRed: "#C91E28",
  gold: "#C5A264",
  goldSoft: "#D8C499",
  line: "#E5D9C9",
  surface: "#FFFFFF",
  surfaceWarm: "#F7F2EA",
};

// 本人が口にした色だけ、和紙とかすみに薄く混ぜる。紐・黒字・白枠の色は固定。
export const TRIP_COLOR = {
  mizuiro: "#82C6CF", ao: "#7B9FC6", midori: "#91AA83", yuyake: "#DC9B71",
  sakura: "#DCACB7", kiiro: "#DCC477", momiji: "#BF8273", murasaki: "#AAA0BF",
  shiro: "#E1EAF0", kon: "#7C8BA7",
};
export const tripTint = (name?: string | null): string | null =>
  name && Object.prototype.hasOwnProperty.call(TRIP_COLOR, name) ? TRIP_COLOR[name as keyof typeof TRIP_COLOR] : null;

// 覚えている色（RememberedColor.tsx）：写真の中で「その色」とみなす範囲。色相（度）・あざやかさ・明るさ（0〜1）。
// 白（雪）と紺（夜空）は色相では分けにくいので、あざやかさと明るさで決める。キーは TRIP_COLOR・visuals.ts の TRIP_COLORS と同じ
export type ColorRange = { hue?: [number, number]; sat: [number, number]; val: [number, number] };
export const COLOR_RANGES: Record<string, ColorRange> = {
  mizuiro: { hue: [160, 196], sat: [0.15, 1], val: [0.3, 1] },
  ao: { hue: [198, 245], sat: [0.22, 1], val: [0.25, 1] },
  midori: { hue: [70, 160], sat: [0.2, 1], val: [0.2, 1] },
  yuyake: { hue: [8, 45], sat: [0.45, 1], val: [0.45, 1] },
  sakura: { hue: [315, 355], sat: [0.12, 0.65], val: [0.55, 1] },
  kiiro: { hue: [42, 66], sat: [0.35, 1], val: [0.45, 1] },
  momiji: { hue: [345, 22], sat: [0.45, 1], val: [0.25, 1] },
  murasaki: { hue: [255, 315], sat: [0.15, 1], val: [0.2, 1] },
  shiro: { sat: [0, 0.1], val: [0.85, 1] },
  kon: { hue: [205, 250], sat: [0.2, 1], val: [0.08, 0.45] },
};
// 一言の中の色の言葉に引く線の色（白は和紙の上で見えないので少し濃く）
export const markColor = (name?: string | null): string | null => (name === "shiro" ? "#BFCCD6" : tripTint(name));

// 書体は同梱のファイルから読む（Zen Maru Gothic 700・Nunito 800。OFL。public/fonts/）。ネットワークに頼らない
export const FONT_JA = "REMORI Zen Maru";
export const FONT_LATIN = "REMORI Nunito";
if (typeof document !== "undefined") {
  const handle = delayRender("書体を読み込む");
  const faces = [
    new FontFace(FONT_JA, `url(${staticFile("fonts/ZenMaruGothic-Bold.ttf")}) format("truetype")`, { weight: "700" }),
    new FontFace(FONT_LATIN, `url(${staticFile("fonts/Nunito.ttf")}) format("truetype")`, { weight: "800" }),
  ];
  Promise.all(faces.map((f) => f.load()))
    .then((loaded) => loaded.forEach((f) => document.fonts.add(f)))
    .finally(() => continueRender(handle));
}

// 長い言葉は、決まった幅に収まるよう文字を小さくする（2行まで）
export const fitSize = (text: string, width: number, max: number, min: number) => Math.max(min, Math.min(max, Math.floor(width / Math.max(1, text.length))));

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;

// 秒。場面の切り替え（フェード）は前後の場面に重ねる
export const TIMING = {
  opening: 4.2,
  photo: 3.2,
  videoMax: 4.5,
  peak: 5.2, // 山場の写真（ほかの写真より長く、ゆっくり寄る）
  peakVideoMax: 6,
  colorExtra: 1, // 覚えている色の場面（写真）は、色が残っていく間を足して少し長く
  quote: 6,
  insight: 6.5,
  ending: 7.8,
  transition: 0.5,
  maxScenes: 12,
};

// 写真が本へ → 1.5秒の結び → 完了の言葉 → 本人の一文。
export const BINDING = { knotAt: 1.1, knotSeconds: 1.5, leadAt: 2.6, keepAt: 3.1 };

// 画面に出す決まった言葉（見本どおり）
export const WORDS = {
  openingLead: "あの思い出を、ずっと、そばに。",
  openingNote: "あの景色も、ちゃんと覚えてるよ。",
  peakLead: "話してくれた、\nあの場面。",
  quoteLead: "あのとき、\nこんなふうに話してくれたね。",
  quoteThanks: "話してくれて、\nありがとう。",
  insightLead: "この思い出の、あなたは",
  endingLead: "この思い出を、ぼくに結んだよ。",
  // REMORIの言葉（docs/brand.md・サイトと同じ。社長 10/18「キャッチコピーみたいなのは最終的なものに」）
  // キャッチコピー（10/21 社長「埋もれる思い出の お守り REMORIで行こう」）。テキストロゴの上に置く
  brandLine: "埋もれる思い出の お守り",
  endingBye: "また、どこかで出会えますように。",
  // おわりの本人の一文に添える、振り返った日（事実だけ）
  keepDate: (date: string) => `${date} に話したこと`,
  // 語りの背骨（第3版 10/18）：場面の見出しを、決まった飾りの文から、本人の話の流れと事実に置きかえる
  beforeLead: "その前は、",
  turnLead: "でも、",
};

// 山場と語りの背骨は維持し、通常の場面には分かる日付だけを添える。
export function sceneLead(scene: { peak?: boolean; beat?: string; dateLabel?: string }): string {
  if (scene.peak) return WORDS.peakLead;
  if (scene.beat === "before") return WORDS.beforeLead;
  if (scene.beat === "turn") return WORDS.turnLead;
  return scene.dateLabel ?? "";
}

// 場面の一言：本人の言ったことそのままなら「」をつける
// 本人の一文の中のかっこ（友だちの言葉など）は『』にして、外の「」と重ならないようにする
export const sceneCaption = (scene: { caption: string; said?: boolean }) =>
  scene.caption && scene.said ? `「${scene.caption.replace(/「/g, "『").replace(/」/g, "』")}」` : scene.caption;
