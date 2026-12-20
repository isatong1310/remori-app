import React from "react";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { COLOR } from "./theme";

type TransitionProps = { kind: "thread" | "album" | "mist" };
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const soft = Easing.bezier(0.22, 0.68, 0.23, 1);

// 3種類を順番に使う。時間と音の境界は元の0.5秒のまま。
const MemoryTransition: React.FC<TransitionPresentationComponentProps<TransitionProps>> = ({ children, presentationDirection, presentationProgress, passedProps }) => {
  const entering = presentationDirection === "entering";
  const p = soft(presentationProgress);
  if (passedProps.kind === "thread") {
    const edge = p * 1080;
    return (
      <AbsoluteFill>
        <AbsoluteFill style={{ clipPath: entering ? `inset(0 ${(1 - p) * 100}% 0 0)` : undefined }}>{children}</AbsoluteFill>
        {entering && p > 0 && p < 1 && (
          <svg viewBox="0 0 1080 1920" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
            <path d={`M${edge} -40 C${edge - 48} 540 ${edge + 48} 1380 ${edge} 1960`} stroke={COLOR.brandRed} strokeWidth="5" opacity={0.7 * Math.sin(p * Math.PI)} fill="none" />
          </svg>
        )}
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ opacity: entering ? p : 1 }}>
      {children}
      {entering && passedProps.kind === "mist" && (
        <AbsoluteFill style={{ background: COLOR.background, opacity: Math.sin(p * Math.PI) * 0.32 }} />
      )}
    </AbsoluteFill>
  );
};

export const memoryTransition = (index: number): TransitionPresentation<TransitionProps> => ({
  component: MemoryTransition,
  props: { kind: (["thread", "album", "mist"] as const)[index % 3] },
});

export function albumPlacement(frame: number, index: number): React.CSSProperties {
  const p = interpolate(frame, [0, 26], [0, 1], { ...clamp, easing: soft });
  return {
    transform: index % 3 === 1 ? `translateY(${(1 - p) * 48}px) rotate(${(1 - p) * -3}deg) scale(${0.97 + p * 0.03})` : undefined,
    transformOrigin: "50% 65%",
  };
}

// 山場だけ、写真の上を淡い光が一度通る。ぼかしフィルターを増やさない。
export const PeakLight: React.FC = () => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [12, 100], [0, 1], clamp);
  return <AbsoluteFill style={{ pointerEvents: "none", background: "linear-gradient(115deg, transparent 25%, rgba(255,249,229,0.65) 50%, transparent 75%)", opacity: Math.sin(p * Math.PI) * 0.24, transform: `translateX(${-65 + p * 130}%)` }} />;
};

// 読み取った細部を基点に、全画面の写真を動かす。移動幅より余白を大きくし、黒い端を出さない。
export function readingPhotoMotion(frame: number, duration: number, motion: "in" | "out" | "left" | "right" | "detail" | "hold", focus: { x: number; y: number }): React.CSSProperties {
  const progress = interpolate(frame, [0, Math.max(1, duration - 1)], [0, 1], { ...clamp, easing: soft });
  // 細部から全体へ一気に開く。切り替えの瞬間だけ少し押し込み、スライドショーに見せない。
  const reveal = interpolate(frame, [0, Math.max(1, Math.min(duration - 1, 24))], [0, 1], { ...clamp, easing: Easing.bezier(0.16, 1, 0.3, 1) });
  const impact = interpolate(frame, [0, 5], [1.05, 1], { ...clamp, easing: Easing.bezier(0.16, 1, 0.3, 1) });
  const zoom = impact * (motion === "in" ? 1.03 + progress * 0.14
    : motion === "out" ? 1.22 - progress * 0.19
      : motion === "detail" ? 1.9 - reveal * 0.82
        : motion === "hold" ? 1 + progress * 0.05 : 1.12);
  const pan = motion === "left" ? 2.8 - progress * 5.6 : motion === "right" ? -2.8 + progress * 5.6 : 0;
  return { scale: zoom, translate: `${pan}% 0`, transformOrigin: `${focus.x * 100}% ${focus.y * 100}%`, objectPosition: `${focus.x * 100}% ${focus.y * 100}%` };
}

// 案内・気づき・うなずき・結びを違う身振りにする。素材の内容や本人の気持ちは演技で補わない。
export function readingRemoriMotion(frame: number, fps: number, action: "guide" | "hop" | "peek" | "listen" | "tie", pace: "natural" | "brisk" | "gentle" = "natural"): React.CSSProperties {
  const time = frame * ({ natural: 1, brisk: 1.25, gentle: .8 }[pace]);
  const enter = interpolate(time, [0, fps * 0.38], [0, 1], { ...clamp, easing: soft });
  if (action === "hop") {
    const jump = interpolate(time, [0, fps * 0.18, fps * 0.42, fps * 0.58, fps * 0.8], [0, -78, 0, -28, 0], clamp);
    return { translate: `0 ${jump}px`, rotate: `${interpolate(time, [0, fps * .18, fps * .42, fps * .65], [-6, 5, -3, 0], clamp)}deg`, scale: interpolate(time, [0, fps * 0.18, fps * 0.42, fps * 0.65], [0.88, 1.06, 0.95, 1], clamp) };
  }
  if (action === "peek") return { translate: `${(1 - enter) * 150}px 0`, rotate: `${-14 + enter * 10}deg` };
  if (action === "listen") return { translate: `0 ${interpolate(time, [0, fps * .3, fps * .65, fps * .95, fps * 1.3], [0, 24, 0, 12, 0], clamp)}px`, rotate: `${interpolate(time, [0, fps * .3, fps * .65, fps * .95, fps * 1.3], [4, -7, 0, -3, 0], clamp)}deg` };
  if (action === "tie") return { scale: interpolate(time, [0, fps * .35, fps * .75, fps * 1.2], [.85, 1.06, .98, 1], clamp), rotate: `${interpolate(time, [0, fps * .35, fps * .75], [-8, 3, 0], clamp)}deg`, translate: `0 ${(1 - enter) * 50}px` };
  return { translate: `${(1 - enter) * 90}px ${(1 - enter) * 35}px`, rotate: `${(1 - enter) * -9}deg`, scale: .93 + enter * .07 };
}
