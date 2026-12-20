import React from "react";
import { Audio, Video } from "@remotion/media";
import { AbsoluteFill, Easing, Freeze, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { EditPlan, EditShot, EditAudio, RemoriCue } from "../edit-plan.mjs";
import { readingPhotoMotion, readingRemoriMotion } from "./Motion";
import { COLOR, FONT_JA, FONT_LATIN } from "./theme";
import { Turnaround } from "./Turnaround";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const out = Easing.bezier(0.16, 1, 0.3, 1);
const pop = Easing.bezier(0.2, 1.5, 0.4, 1);
const textSize = (text: string, width: number, height: number, largest: number) => Math.min(largest, Math.max(24, Math.floor(Math.sqrt(width * height / (Math.max(1, [...text].length) * 1.55)))));
const quoted = (text: string) => `「${text.replace(/「/gu, "『").replace(/」/gu, "』")}」`;
const shadow = "0 4px 36px rgba(0,0,0,.6), 0 2px 8px rgba(0,0,0,.55)";

// 文節の途中で折り返さない。助詞や閉じかっこは前の語につなげる。
const segmenter = new (Intl as unknown as { Segmenter: new (locale: string, options: object) => { segment(text: string): Iterable<{ segment: string }> } }).Segmenter("ja", { granularity: "word" });
export function phrases(text: string): string[] {
  const result: string[] = [];
  for (const { segment } of segmenter.segment(text)) {
    if (result.length && /^[ぁ-ゖー、。！？!?」』）)]{1,3}$/u.test(segment)) result[result.length - 1] += segment;
    else if (result.length && /[「『（(]$/u.test(result[result.length - 1])) result[result.length - 1] += segment;
    else result.push(segment);
  }
  return result;
}
const Phrased: React.FC<{ text: string }> = ({ text }) => <>{phrases(text).map((part, index) => <span key={index} style={{ display: "inline-block" }}>{part}</span>)}</>;

// 字幕の実際の枠を測れるようにする。読み取りのあやしい言葉はコンパイラから渡されない。
const Caption: React.FC<{ text: string; kind: "owner" | "speech"; paper?: boolean }> = ({ text, kind, paper = false }) => {
  if (!text.trim()) return null;
  const shown = quoted(text);
  return <div data-review-caption={kind} style={{
    position: "absolute", left: 70, right: 70, ...(paper ? { top: "28%" } : { bottom: 170 }),
    ...(paper ? { padding: "46px 40px", color: COLOR.ink } : { padding: "0 10px", color: "#fff", textShadow: shadow }),
    boxSizing: "border-box", fontFamily: FONT_JA, fontSize: textSize(shown, 860, paper ? 660 : 370, paper ? 84 : 66), lineHeight: 1.55, textAlign: "center",
  }}><Phrased text={shown} /></div>;
};

const Paper: React.FC = () => <AbsoluteFill style={{ background: COLOR.background }}>
  <Img src={staticFile("remori/textures/washi-light.webp")} style={{ position: "absolute", width: "100%", height: "100%", objectFit: "cover", opacity: 0.24 }} />
  <div style={{ position: "absolute", top: 110, left: 80, right: 80, height: 3, background: COLOR.goldSoft }} />
</AbsoluteFill>;

const Flash: React.FC<{ frames?: number }> = ({ frames = 5 }) => {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={{ background: "#fff", opacity: interpolate(frame, [0, frames], [0.9, 0], clamp), pointerEvents: "none" }} />;
};

// 登録した「何の・誰と・どこ・いつ」を、動いている素材の上で最初に見せる。
const Opening: React.FC<{ opening: EditPlan["opening"]; duration: number }> = ({ opening, duration }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const motion = readingPhotoMotion(frame, duration, opening.kind === "photo" ? "in" : "hold", opening.focus ?? { x: .5, y: .5 });
  const lift = (start: number) => ({ opacity: interpolate(frame, [start, start + 8], [0, 1], clamp), translate: `0 ${interpolate(frame, [start, start + 12], [28, 0], { ...clamp, easing: out })}px` });
  const title = interpolate(frame, [4, 15], [0.7, 1], { ...clamp, easing: pop });
  const lines = (["who", "where"] as const).map((key) => opening[key]).filter(Boolean).join("・");
  return <AbsoluteFill data-review-opening="registration" style={{ overflow: "hidden", background: COLOR.ink }}>
    {opening.kind === "video" && opening.src ? <Video src={opening.src} trimBefore={Math.round((opening.from ?? 0) * fps)} muted objectFit="cover" style={{ width: "100%", height: "100%", ...motion, objectPosition: undefined }} />
      : opening.kind === "photo" && opening.src ? <Img src={opening.src} style={{ width: "100%", height: "100%", objectFit: "cover", ...motion }} /> : <Paper />}
    {opening.src && <AbsoluteFill style={{ background: "linear-gradient(rgba(0,0,0,.62), rgba(0,0,0,.18) 42%, transparent 60%)" }} />}
    <div style={{ position: "absolute", left: 70, right: 70, top: 190, color: opening.src ? "#fff" : COLOR.ink, textShadow: opening.src ? shadow : undefined }}>
      <div data-review-caption="title" style={{ fontFamily: FONT_JA, fontSize: textSize(opening.title, 940, 340, 112), lineHeight: 1.3, transform: `scale(${title})`, transformOrigin: "0% 50%", opacity: frame < 4 ? 0 : 1 }}><Phrased text={opening.title} /></div>
      {!!lines && <div data-review-caption="who" style={{ fontFamily: FONT_JA, fontSize: 54, lineHeight: 1.45, marginTop: 34, ...lift(14) }}><Phrased text={lines} /></div>}
      {!!opening.when && <div data-review-caption="when" style={{ fontFamily: `${FONT_LATIN}, ${FONT_JA}`, fontSize: 46, lineHeight: 1.45, marginTop: 12, ...lift(22) }}>{opening.when}</div>}
    </div>
  </AbsoluteFill>;
};

// 山場の一語。本人の言葉にあるものだけがここまで届く。
const BigWord: React.FC<{ word: string; duration: number }> = ({ word, duration }) => {
  const frame = useCurrentFrame();
  const start = Math.min(12, Math.floor(duration / 3));
  const scale = interpolate(frame, [start, start + 9], [0.55, 1], { ...clamp, easing: pop });
  return <div data-review-caption="word" style={{ position: "absolute", top: 720, left: 40, right: 40, textAlign: "center", fontFamily: FONT_JA, color: "#fff", fontSize: textSize(word, 1000, 300, 200), textShadow: shadow, opacity: frame < start ? 0 : 1, transform: `scale(${scale})` }}>{word}</div>;
};

const Shot: React.FC<{ shot: EditShot; duration: number; speechShowing: boolean }> = ({ shot, duration, speechShowing }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (shot.kind === "paper" || !shot.src) return <AbsoluteFill data-review-shot={shot.mediaId}><Paper /><Caption text={shot.caption} kind="owner" paper /></AbsoluteFill>;
  const motion = readingPhotoMotion(frame, duration, shot.motion, shot.focus);
  const fade = shot.kind === "freeze" ? interpolate(frame, [0, 30], [1, 0.72], clamp) : 1;
  return <AbsoluteFill data-review-shot={shot.mediaId} data-review-motion={shot.motion} style={{ overflow: "hidden", background: COLOR.ink }}>
    <AbsoluteFill style={{ filter: fade < 1 ? `saturate(${fade})` : undefined }}>
      {shot.kind === "photo" ? <Img src={shot.src} style={{ width: "100%", height: "100%", objectFit: "cover", ...motion }} />
        : shot.kind === "freeze" ? <Freeze frame={Math.round((shot.freezeAt ?? shot.from) * fps)}><Video src={shot.src} muted objectFit="cover" style={{ width: "100%", height: "100%", transformOrigin: motion.transformOrigin }} /></Freeze>
          : <Video src={shot.src} trimBefore={Math.round(shot.from * fps)} durationInFrames={Math.max(1, Math.round((shot.to - shot.from) * fps))} muted objectFit="cover" style={{ width: "100%", height: "100%", ...motion, objectPosition: undefined }} />}
    </AbsoluteFill>
    {shot.captionKind === "owner" && !speechShowing && <Caption text={shot.caption} kind="owner" />}
    {!!shot.dateLabel && shot.showDate !== false && <div data-review-caption="date" style={{ position: "absolute", top: 150, left: 70, fontFamily: FONT_JA, fontSize: 44, color: "#fff", textShadow: shadow }}>{shot.dateLabel}</div>}
    {!!shot.word && <BigWord word={shot.word} duration={duration} />}
    {shot.peak && shot.kind === "video" && <Flash />}
    {shot.kind === "freeze" && <Flash frames={4} />}
  </AbsoluteFill>;
};

const PaperWords: React.FC<{ text: string; ending?: boolean }> = ({ text, ending = false }) => <AbsoluteFill data-review-paper={ending ? "ending" : "quote"}>
  <Paper />
  <Caption text={text} kind="owner" paper />
  {ending && <Img src={staticFile("remori/brand/logo.webp")} style={{ position: "absolute", width: 270, left: 405, bottom: 100 }} />}
</AbsoluteFill>;

// 本人が「合ってる」と確かめた仮説。自己理解から動画へ戻る矢印。
const InsightCard: React.FC<{ label: string }> = ({ label }) => {
  const frame = useCurrentFrame();
  const scale = interpolate(frame, [8, 18], [0.8, 1], { ...clamp, easing: pop });
  return <AbsoluteFill data-review-paper="insight">
    <Paper />
    <div style={{ position: "absolute", left: 70, right: 70, top: "28%", textAlign: "center", color: COLOR.ink, fontFamily: FONT_JA }}>
      <div style={{ fontSize: 50, opacity: interpolate(frame, [0, 8], [0, 1], clamp) }}>この思い出の、きみは</div>
      <div data-review-caption="insight" style={{ fontSize: textSize(label, 900, 300, 104), lineHeight: 1.35, marginTop: 40, textWrap: "balance", transform: `scale(${scale})`, opacity: frame < 8 ? 0 : 1 }}><Phrased text={label} /></div>
    </div>
  </AbsoluteFill>;
};

const Remori: React.FC<{ cue: RemoriCue }> = ({ cue }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const action = cue.action;
  const size = action === "tie" ? 420 : action === "guide" || action === "listen" ? 360 : 280;
  const position: React.CSSProperties = action === "guide" ? { right: 50, bottom: 190 }
    : action === "tie" ? { left: 330, bottom: 250 }
      : action === "peek" ? { left: -20, bottom: 300 }
        : action === "listen" ? { right: 80, bottom: 240 } : { right: 45, bottom: 300 };
  const tie = interpolate(frame, [fps * 0.18, fps * 0.9], [0, 1], clamp);
  const bubble = interpolate(frame, [6, 14], [0.7, 1], { ...clamp, easing: pop });
  return <>
    <Img data-review-remori={action} src={staticFile(`remori/characters/${action === "tie" ? "book" : cue.mood}.webp`)} style={{ position: "absolute", width: size, height: size, objectFit: "contain", ...position, ...readingRemoriMotion(frame, fps, action) }} />
    {!!cue.line && <div data-review-caption="remori" style={{ position: "absolute", left: 245, right: 60, bottom: 470, display: "flex", opacity: frame < 6 ? 0 : 1, transform: `scale(${bubble})`, transformOrigin: "0% 100%" }}>
      <div style={{ background: COLOR.surface, color: COLOR.ink, border: `3px solid ${COLOR.goldSoft}`, borderRadius: 34, padding: "20px 34px", fontFamily: FONT_JA, fontSize: textSize(cue.line, 720, 200, 54), lineHeight: 1.4 }}><Phrased text={cue.line} /></div>
    </div>}
    {action === "tie" && <Img src={staticFile("remori/ornaments/red-knot.svg")} style={{ position: "absolute", left: 460, bottom: 220, width: 160, height: 104, objectFit: "contain", opacity: tie, scale: 0.8 + tie * 0.2 }} />}
  </>;
};

const Sound: React.FC<{ track: EditAudio; quiet: EditPlan["quiet"] }> = ({ track, quiet }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!track.src) return null;
  const duration = Math.max(1, Math.round((track.to - track.from) * fps));
  const edge = Math.min(7, Math.max(1, Math.floor(duration / 3)));
  const globalTime = track.at + frame / fps;
  const silent = globalTime >= quiet.at && globalTime < quiet.at + quiet.duration;
  // Sequence内の時計で包絡線を決め、素材の切り出し開始時刻による音量のずれを避ける。
  const level = silent ? 0 : track.volume * Math.min(1, frame / edge, Math.max(0, (duration - 1 - frame) / edge));
  return <Audio src={track.src} trimBefore={Math.round(track.from * fps)} durationInFrames={duration} volume={Math.max(0, level)} />;
};

// 家のPCとLambdaが同じ編集の秒数を読む。映像はハードカット、音だけが場面をまたぐ。
const LegacyThreeArrows: React.FC<{ edit: EditPlan }> = ({ edit }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const at = (seconds: number) => Math.round(seconds * fps);
  const length = (seconds: number) => Math.max(1, at(seconds));
  const speechShowing = edit.captions.some((caption) => frame >= at(caption.at) && frame < at(caption.at + caption.duration));
  let priorDate = "";
  const shots = edit.shots.map((shot) => {
    const showDate = !!shot.dateLabel && shot.dateLabel !== priorDate;
    if (shot.dateLabel) priorDate = shot.dateLabel;
    return { ...shot, showDate };
  });
  return <AbsoluteFill lang="ja" data-review-edit="three-arrows" style={{ background: COLOR.background, color: COLOR.ink, fontFamily: FONT_JA, overflow: "hidden" }}>
    {shots.map((shot, index) => <Sequence key={`shot:${index}`} from={at(shot.at)} durationInFrames={length(shot.duration)} name={`${shot.kind}:${shot.mediaId}`}><Shot shot={shot} duration={length(shot.duration)} speechShowing={speechShowing} /></Sequence>)}
    <Sequence durationInFrames={length(edit.opening.duration)} name="登録した思い出"><Opening opening={edit.opening} duration={length(edit.opening.duration)} /></Sequence>
    {edit.quote.text && <Sequence from={at(edit.quote.at)} durationInFrames={length(edit.quote.duration)} name="本人の言葉"><PaperWords text={edit.quote.text} /></Sequence>}
    {edit.insight && <Sequence from={at(edit.insight.at)} durationInFrames={length(edit.insight.duration)} name="この思い出のきみ"><InsightCard label={edit.insight.label} /></Sequence>}
    <Sequence from={at(edit.ending.at)} durationInFrames={length(edit.ending.duration)} name="この思い出を結ぶ"><PaperWords text={edit.ending.text} ending /></Sequence>
    {edit.remori.map((cue, index) => <Sequence key={`remori:${index}`} from={at(cue.at)} durationInFrames={length(cue.duration)} name={`REMORI:${cue.action}`}><Remori cue={cue} /></Sequence>)}
    {edit.captions.map((caption, index) => <Sequence key={`speech:${index}`} from={at(caption.at)} durationInFrames={length(caption.duration)} name="動画の中の声"><Caption text={caption.text} kind="speech" /></Sequence>)}
    {edit.audio.map((track, index) => <Sequence key={`audio:${index}`} from={at(track.at)} durationInFrames={length(track.to - track.from)} name={`原音:${track.role}`} layout="none"><Sound track={track} quiet={edit.quiet} /></Sequence>)}
  </AbsoluteFill>;
};

// 保存済みのv1はそのまま再生し、新しい思い出は素材が続くv2へ。
export const ThreeArrows: React.FC<{ edit: EditPlan }> = ({ edit }) => edit.version === 2 ? <Turnaround edit={edit} /> : <LegacyThreeArrows edit={edit} />;
