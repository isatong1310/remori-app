import React from "react";
import { continueRender, delayRender, Easing, Img, interpolate, useCurrentFrame } from "remotion";
import { COLOR_RANGES, ColorRange } from "./theme";

// 覚えている色（10/18 社長「水色が綺麗だったとかだったらその水色の部分で何か演出を作る」）。
// 本人がこの写真について言った色（「川の水色がきれいだった」）だけを残し、ほかの色を静かに引いていく。
// 記憶の中では、目にとまった色だけが鮮やかに残る。画面に見えている所にその色がほとんど無いとき（1%未満）と、
// 写真を読めないとき（8秒で待ち切る）は何もしない。そのときは onResult(false) で、一言の線と出る時間も、ふつうの場面に戻す
const MIN_COVERAGE = 0.01;
const WAIT_MS = 8000;
const LONG_SIDE = 900; // 色を調べる大きさ（長い辺）。画面の写真の枠より少し大きい
const FEATHER = { hue: 10, sat: 0.08, val: 0.08 };
const PAPER = [255, 254, 252]; // 引いた色は、動画の和紙の白に少し寄せる
const KEEP_HINT = 0.12; // 引いた所にも、元の色を少しだけ残す（真っ白黒にしない）
const KEEP_VIVID = 1.12;

const unit = (x: number) => Math.max(0, Math.min(1, x));
// 範囲 [lo, hi] の内側の端をぼかす（範囲の外は0）。下の端が0（白のあざやかさ）・上の端が1のときは、端まで1（真っ白も白・10/18 Codexの見直し）
const within = (x: number, [lo, hi]: [number, number], feather: number) =>
  Math.min(lo <= 0 ? 1 : unit((x - lo) / feather), hi >= 1 ? 1 : unit((hi - x) / feather));

// その色らしさ（0〜1）。色相は円なので、範囲の真ん中からの角度で測る
export function colorWeight(r: number, g: number, b: number, range: ColorRange): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const s = max ? d / max : 0;
  const w = within(s, range.sat, FEATHER.sat) * within(max / 255, range.val, FEATHER.val);
  if (!w || !range.hue) return w;
  const h = d === 0 ? 0 : max === r ? (((g - b) / d) % 6 + 6) % 6 * 60 : max === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60;
  const [lo, hi] = range.hue;
  const half = ((hi - lo + 360) % 360) / 2;
  const center = (lo + half) % 360;
  const dist = Math.abs((((h - center) % 360) + 540) % 360 - 180);
  return w * unit((half + FEATHER.hue - dist) / FEATHER.hue);
}

// 画面の枠に見えている所（cover で切り抜き、最後に1.1倍まで寄る）。幅・高さに対する割合
export function visibleBox(width: number, height: number, aspect: number, zoom = 1.1) {
  const fitW = width / height > aspect ? (height * aspect) / width : 1;
  const fitH = width / height > aspect ? 1 : width / aspect / height;
  const w = fitW / zoom;
  const h = fitH / zoom;
  return { x0: (1 - w) / 2, x1: (1 + w) / 2, y0: (1 - h) / 2, y1: (1 + h) / 2 };
}

// 画素をその場で書きかえ、見えている所 box でのその色の割合を返す
export function keepOnlyColor(data: Uint8ClampedArray, range: ColorRange, width = 1, box = { x0: 0, x1: 1, y0: 0, y1: 1 }): number {
  const height = data.length / 4 / width;
  let total = 0;
  let seen = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const w = colorWeight(r, g, b, range);
    const px = ((i / 4) % width + 0.5) / width;
    const py = (Math.floor(i / 4 / width) + 0.5) / height;
    if (px >= box.x0 && px <= box.x1 && py >= box.y0 && py <= box.y1) { total += w; seen++; }
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const base = [r, g, b].map((c, k) => (lum * 0.88 + PAPER[k] * 0.12) * (1 - KEEP_HINT) + c * KEEP_HINT);
    // 残す色は、ほんの少しだけあざやかに（元の色から離れすぎない）
    const vivid = [r, g, b].map((c) => Math.max(0, Math.min(255, lum + (c - lum) * KEEP_VIVID)));
    data[i] = base[0] * (1 - w) + vivid[0] * w;
    data[i + 1] = base[1] * (1 - w) + vivid[1] * w;
    data[i + 2] = base[2] * (1 - w) + vivid[2] * w;
  }
  return seen ? total / seen : 0;
}

export const RememberedColor: React.FC<{
  src: string; color: string; style: React.CSSProperties; from: number; to: number; aspect: number; onResult?: (applied: boolean) => void;
}> = ({ src, color, style, from, to, aspect, onResult }) => {
  const frame = useCurrentFrame();
  const [kept, setKept] = React.useState<string | null>(null);
  const [handle] = React.useState(() => delayRender("覚えている色を調べる"));
  // 待ちの解除は1回だけ（場面が途中で外れたときも、書き出しを止めない）。結果の知らせ先は毎回変わってもよいように ref で持つ
  const released = React.useRef(false);
  const report = React.useRef(onResult);
  report.current = onResult;
  React.useEffect(() => {
    const release = () => {
      if (released.current) return;
      released.current = true;
      continueRender(handle);
    };
    const range = COLOR_RANGES[color];
    let done = false;
    const finish = (url: string | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      setKept(url);
      report.current?.(!!url);
      release();
    };
    const timer = setTimeout(() => finish(null), WAIT_MS);
    if (!range) return finish(null);
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      try {
        const scale = Math.min(1, LONG_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) return finish(null);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        const coverage = keepOnlyColor(pixels.data, range, canvas.width, visibleBox(canvas.width, canvas.height, aspect));
        if (coverage < MIN_COVERAGE) return finish(null);
        context.putImageData(pixels, 0, 0);
        finish(canvas.toDataURL("image/jpeg", 0.92));
      } catch {
        finish(null); // 別のサイトの写真で色を読めないときは、ふつうの写真のまま
      }
    };
    image.onerror = () => finish(null);
    image.src = src;
    return () => {
      done = true;
      clearTimeout(timer);
      release();
    };
  }, [src, color, handle, aspect]);
  const t = interpolate(frame, [from, to], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
  return (
    <>
      <Img src={src} style={style} />
      {kept && <Img src={kept} style={{ ...style, position: "absolute", inset: 0, opacity: t }} />}
    </>
  );
};
