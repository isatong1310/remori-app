import React from "react";
import { Audio, Video } from "@remotion/media";
import { Easing, Freeze, Img, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { bindingScenes, closingVideoFrame, Scene } from "./schema";
import { BINDING, COLOR } from "./theme";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
// red-knot.svg と thread-divider.svg の曲線。会話側の TalkProgress も同じ形・順番を使う。
const knot = "M40 25C24-4 2 9 17 27c7 8 15 2 23-2C57-3 80 10 64 27c-7 7-16 3-24-2m0 0c-4 8-7 13-13 18m13-18c4 8 8 13 14 18";

export const BindingThread: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps - BINDING.knotAt;
  const reach = interpolate(t, [0, 0.5], [0.08, 1], { ...clamp, easing: Easing.inOut(Easing.ease) });
  const loop = interpolate(t, [0.5, 0.8], [0, 1], clamp);
  // 結ぶところだけ短く加速し、揺り戻しは一度で収める（全体1.5秒）。
  const size = interpolate(t, [0.5, 0.8, 1.02, 1.16, 1.4, 1.5], [1.6, 1.6, 0.9, 1.08, 0.98, 1], clamp);
  const angle = interpolate(t, [1.02, 1.16, 1.4, 1.5], [-6, 3, -0.8, 0], clamp);
  const end = interpolate(loop, [0, 1], [171, 151]);
  // 紐がしなって飛んできて（波が大きい）、結んだ瞬間にきゅっと張る（社長 10/18「もう少しダイナミック…太くなってもいい」）
  const wave = interpolate(t, [0, 0.5, 0.8, 0.95, 1.1], [26, 12, 8, -3, 0], clamp);
  const tug = interpolate(t, [0.8, 0.92, 1.1], [1, 1.04, 1], clamp);
  // 結び目に、赤い光がふわっと広がって消える
  const pulse = interpolate(t, [0.8, 1.4], [0, 1], clamp);
  // 紐の太さ：社長 10/17「もう少し太い方がいい」→ 3.5/7、10/18「太くなってもいい」→ 6/12
  return (
    <>
      <svg viewBox="0 0 342 40" style={{ position: "absolute", left: 120, top: 910, width: 840, height: 100, overflow: "visible", opacity: t < 0 ? 0 : 1 }} fill="none" stroke={COLOR.brandRed} strokeLinecap="round" strokeLinejoin="round">
        <circle cx="171" cy="20" r={14 + pulse * 46} fill={COLOR.brandRed} stroke="none" opacity={pulse > 0 && pulse < 1 ? 0.28 * (1 - pulse) : 0} />
        <g transform={`translate(171 20) scale(${tug} 1) translate(-171 -20)`}>
          <path d={`M2 20 C38 ${20 + wave} 57 ${20 - wave} 93 19 S132 ${20 + wave * 0.6} ${end} 20`} strokeWidth="6" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - reach} />
          <path d={`M340 20 C304 ${20 - wave} 285 ${20 + wave} 249 21 S210 ${20 - wave * 0.6} ${342 - end} 20`} strokeWidth="6" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - reach} />
        </g>
        <g transform={`translate(171 20) rotate(${angle}) scale(${size}) translate(-20 -12.5)`} opacity={loop}>
          <path d={knot} transform="scale(.5)" strokeWidth="12" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - loop} />
        </g>
      </svg>
      {/* 布に続く実録チャイムの打点（音源内0.15秒）を、結びが締まる0.8秒へ合わせる。 */}
      <Sequence from={Math.round((BINDING.knotAt + 0.8 - 0.15) * fps)} durationInFrames={Math.round(fps)} layout="none">
        <Audio src={staticFile("sounds/bind.wav")} playbackRate={1} volume={0.55} />
      </Sequence>
    </>
  );
};

// 最大3枚の実際の素材を本の表紙の中心へ。動画の縮小版は静止・消音し、原音を重ねない。
export const PhotosIntoBook: React.FC<{ scenes: Scene[] }> = ({ scenes }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const chosen = bindingScenes(scenes);
  // 取り込みが終わった縮小素材は外す。特に動画のデコードを読書中まで続けない。
  if (frame / fps >= BINDING.knotAt) return null;
  return <>{chosen.map((scene, i) => {
    const start = 0.16 + i * 0.1;
    const p = interpolate(frame / fps, [start, start + 0.7], [0, 1], { ...clamp, easing: Easing.bezier(0.4, 0, 0.65, 1) });
    const x = 540 + (i - (chosen.length - 1) / 2) * 290;
    const y = 440 + Math.abs(i - (chosen.length - 1) / 2) * 70;
    const opacity = interpolate(frame / fps, [start - 0.12, start, start + 0.61, start + 0.7], [0, 1, 1, 0], clamp);
    return <div key={`${scene.src}-${i}`} style={{ position: "absolute", left: x + (540 - x) * p - 100, top: y + (945 - y) * p - 120, width: 200, height: 240, border: "7px solid white", borderBottomWidth: 20, borderRadius: 12, overflow: "hidden", boxSizing: "border-box", background: COLOR.surface, opacity, transform: `scale(${1 - p * 0.94}) rotate(${(i - 1) * 5 * (1 - p)}deg)`, boxShadow: "0 8px 20px rgba(51,45,43,0.12)" }}>
      {scene.kind === "photo" ? <Img src={scene.src} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Freeze frame={closingVideoFrame(scene)}><Video src={scene.src} muted objectFit="cover" style={{ width: "100%", height: "100%" }} /></Freeze>}
    </div>;
  })}</>;
};
