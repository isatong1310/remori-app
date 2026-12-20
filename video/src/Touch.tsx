import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { COLOR, FONT_JA } from "./theme";

// 素材と演出の部品（10/18 社長「色に関してはあくまで一つの例…抽象的な概念だけを覚えて応用をしてほしい」）。
// どの素材にどの部品をどう組み合わせるかは、AIが旅ごとに決める（src/lib/server/cooking/persona.ts の touches）。ここは部品だけ。
// 部品：光（warm・cool・sparkle）、言葉の見せ方（big・beat・soft・echo）、REMORIのひとこと。色を残す部品は RememberedColor.tsx、時間の流れ（pace）は Dish.tsx。
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ease = Easing.bezier(0.22, 0.68, 0.23, 1);
const sec = (s: number) => Math.round(s * 30);

export type WordStyle = "big" | "beat" | "soft" | "echo";

// 光：写真の上を、やわらかい光がゆっくり横切る。sparkle は小さなきらめきが順に光る
const SPARKS = [
  [18, 22, 0], [72, 16, 0.5], [84, 44, 1.1], [30, 52, 0.8], [58, 30, 1.6], [12, 70, 1.3],
] as const;
export const LightOverlay: React.FC<{ kind: "warm" | "cool" | "sparkle" }> = ({ kind }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const fade = interpolate(frame, [0, sec(0.6), durationInFrames - sec(0.4), durationInFrames], [0, 1, 1, 0], clamp);
  if (kind === "sparkle") {
    return (
      <AbsoluteFill style={{ opacity: fade }}>
        {SPARKS.map(([x, y, delay], i) => {
          const t = frame - sec(0.5 + delay);
          const glow = t < 0 ? 0 : Math.max(0, Math.sin((t / sec(1.2)) * Math.PI)) * (t < sec(2.4) ? 1 : 0);
          return (
            <svg key={i} viewBox="-10 -10 20 20" style={{ position: "absolute", left: `${x}%`, top: `${y}%`, width: 38, height: 38, opacity: glow, transform: `scale(${0.6 + glow * 0.5})` }}>
              <path d="M0 -9 L2 -2 L9 0 L2 2 L0 9 L-2 2 L-9 0 L-2 -2 Z" fill="#FFF6DD" />
            </svg>
          );
        })}
      </AbsoluteFill>
    );
  }
  const x = interpolate(frame, [0, durationInFrames], [-20, 110], clamp);
  const tint = kind === "warm" ? "255,176,92" : "150,200,255";
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      {/* 写真全体を、その光の色にうすく染める */}
      <AbsoluteFill style={{ background: `rgba(${tint},0.3)`, mixBlendMode: "soft-light" }} />
      {/* やわらかい光が、ゆっくり横切る（もやの塊に見えないよう、広くうすく） */}
      <AbsoluteFill style={{ background: `radial-gradient(85% 70% at ${x}% 36%, rgba(${tint},0.5), rgba(${tint},0) 75%)`, mixBlendMode: "screen" }} />
    </AbsoluteFill>
  );
};

// 言葉の動き（at＝言葉が出る秒）
export function wordMotion(style: WordStyle, frame: number, at: number): React.CSSProperties {
  const t0 = sec(at + 0.35);
  if (style === "big") {
    const k = interpolate(frame, [t0, t0 + 12], [1, 1.3], { ...clamp, easing: ease });
    return { display: "inline-block", transform: `scale(${k})`, transformOrigin: "50% 80%", margin: `0 ${0.15 * (k - 1) * 4}em` };
  }
  if (style === "beat") {
    const k = interpolate(frame, [t0, t0 + 4, t0 + 8, t0 + 12, t0 + 16], [1, 1.22, 1, 1.14, 1], clamp);
    return { display: "inline-block", transform: `scale(${k})`, transformOrigin: "50% 80%" };
  }
  if (style === "soft") {
    return { opacity: interpolate(frame, [t0, t0 + 30], [0.1, 1], clamp), letterSpacing: `${interpolate(frame, [t0, t0 + 30], [0.3, 0], clamp)}em` };
  }
  return {};
}

const Stamp: React.FC<{ word: string; style: React.CSSProperties; box: React.CSSProperties }> = ({ word, style, box }) => (
  <div style={{ position: "absolute", ...box }}>
    <div
      style={{
        fontFamily: FONT_JA,
        fontSize: 54,
        color: COLOR.ink,
        background: "rgba(255,254,252,0.93)",
        borderRadius: 18,
        padding: "8px 24px",
        boxShadow: "0 8px 20px rgba(51,45,43,0.14)",
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      「{word}」
    </div>
  </div>
);

// 写真の上の「」つきの言葉。echo は同じ言葉が3回、少しずつずれて重なる（口ぐせ）。ほかは1つ（場面の一言にその言葉がないとき）
const ECHO = [
  { left: "6%", top: "60%", rotate: -6 },
  { left: "44%", top: "44%", rotate: 4 },
  { left: "16%", top: "26%", rotate: -3 },
];
export const WordStamps: React.FC<{ word: string; style: WordStyle; at: number }> = ({ word, style, at }) => {
  const frame = useCurrentFrame();
  if (style === "echo") {
    return (
      <>
        {ECHO.map((p, i) => {
          const t = interpolate(frame, [sec(at + 0.3 + i * 0.35), sec(at + 0.3 + i * 0.35) + 8], [0, 1], { ...clamp, easing: ease });
          return <Stamp key={i} word={word} box={{ left: p.left, top: p.top }} style={{ opacity: t, transform: `scale(${0.7 + 0.3 * t}) rotate(${p.rotate}deg)` }} />;
        })}
      </>
    );
  }
  const t = interpolate(frame, [sec(at + 0.2), sec(at + 0.2) + 10], [0, 1], { ...clamp, easing: ease });
  return <Stamp word={word} box={{ left: "8%", top: "66%" }} style={{ opacity: t, ...wordMotion(style, frame, at) }} />;
};

// REMORIのひとこと（吹き出し）。REMORIの左に、本人へのつっこみ・受け止めを出す
export const RemoriLine: React.FC<{ text: string; at: number }> = ({ text, at }) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [sec(at), sec(at) + 10], [0, 1], { ...clamp, easing: ease });
  return (
    <div style={{ position: "absolute", right: 268, top: 1400, opacity: t, translate: `${(1 - t) * 18}px 0` }}>
      <div
        style={{
          position: "relative",
          fontFamily: FONT_JA,
          fontSize: 36,
          color: COLOR.ink,
          background: COLOR.surface,
          border: `3px solid ${COLOR.line}`,
          borderRadius: 26,
          padding: "14px 26px",
          maxWidth: 600,
          lineHeight: 1.4,
          boxShadow: "0 8px 20px rgba(51,45,43,0.10)",
        }}
      >
        {text}
        <div style={{ position: "absolute", right: -16, top: "50%", width: 26, height: 26, background: COLOR.surface, borderTop: `3px solid ${COLOR.line}`, borderRight: `3px solid ${COLOR.line}`, transform: "translateY(-50%) rotate(45deg)" }} />
      </div>
    </div>
  );
};
