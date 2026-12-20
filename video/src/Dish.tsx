import { Audio, Video } from "@remotion/media";
import { linearTiming, TransitionSeries } from "@remotion/transitions";
import React from "react";
import { AbsoluteFill, Easing, Freeze, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { DishProps, KEEP_AT, Scene, closingVideoFrame, contentFrames, selectedScenes, segmentFrames, totalFrames, TRANSITION_FRAMES, typingSeconds } from "./schema";
import { BINDING, COLOR, fitSize, FONT_JA, FONT_LATIN, markColor, sceneCaption, sceneLead, tripTint, WORDS } from "./theme";
import { RememberedColor } from "./RememberedColor";
import { LightOverlay, RemoriLine, WordStamps, wordMotion, type WordStyle } from "./Touch";
import { BindingThread, PhotosIntoBook } from "./Binding";
import { albumPlacement, memoryTransition, PeakLight } from "./Motion";
import { ThreeArrows } from "./ThreeArrows";
import { BrandEnding } from "./BrandEnding";
import { musicVolumeAt } from "../music.mjs";

const TripTint = React.createContext<string | null>(null);

// 思い出動画（デザイン部の見本 5場面：はじまり → 写真の場面 → 本人の言葉 → この旅のあなた → おわり）。
// 音：本人が撮った動画の場面だけ、撮ったときの音を流す（社長 10/15「動画がある場合はその時の音声なども入れるといい」）。写真と言葉の場面は音なし。
// 場面の切りかわりで音がぷつっと切れないよう、はじめと終わりを短く小さくする。
const sceneVolume = (frame: number, duration: number, level: number) =>
  level * interpolate(frame, [0, 8, Math.max(9, duration - 10), duration], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
const ease = Easing.bezier(0.22, 0.68, 0.23, 1);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const sec = (s: number) => Math.round(s * 30);
// 覚えている色が残っていく時間（秒）と、写真の枠の中の縦横比（Frame の幅940・高さ1150から白い縁を除いた所）
const COLOR_FROM = 0.5;
const COLOR_TO = 2;
const FRAME_ASPECT = 924 / 1134;
// 日本語を文節で折り返す（「続けばい／いな」のような切れ方をしない。lang="ja" とセット）
const phrase: React.CSSProperties = { wordBreak: "auto-phrase" as React.CSSProperties["wordBreak"], lineBreak: "strict", textWrap: "balance" };

// ふわっと出す（下から少し）
const Rise: React.FC<{ at?: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ at = 0, children, style }) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [sec(at), sec(at) + 12], [0, 1], { ...clamp, easing: ease });
  return <div style={{ ...style, opacity: t, translate: `0px ${(1 - t) * 26}px` }}>{children}</div>;
};

const Knot: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 64, style }) => (
  <Img src={staticFile("remori/ornaments/red-knot.svg")} style={{ width: size, height: size * 0.66, objectFit: "contain", ...style }} />
);

// 「――― 結び ―――」の区切り
const Divider: React.FC<{ at?: number }> = ({ at = 0 }) => {
  const frame = useCurrentFrame();
  const w = interpolate(frame, [sec(at), sec(at) + 15], [0, 150], { ...clamp, easing: ease });
  const line = { width: w, height: 3, background: COLOR.brandRed, opacity: 0.75, borderRadius: 2 };
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, marginTop: 18 }}>
      <div style={line} />
      <Knot size={70} />
      <div style={line} />
    </div>
  );
};

const Remori: React.FC<{ mood: string; size: number; style?: React.CSSProperties; at?: number }> = ({ mood, size, style, at = 0 }) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [sec(at), sec(at) + 14], [0, 1], { ...clamp, easing: ease });
  // 1回だけ小さく会釈する（下3px → 元の位置。1080px幅なので9px）
  const bow = interpolate(frame, [sec(at) + 14, sec(at) + 32], [9, 0], clamp);
  return (
    <Img
      src={staticFile(`remori/characters/${mood}.webp`)}
      style={{ position: "absolute", width: size, height: size, objectFit: "contain", opacity: t, translate: `0px ${(1 - t) * 30 + bow}px`, ...style }}
    />
  );
};

// 背景：写真（なければ和紙）に、文字が読めるよう白いかすみを重ねる
const Backdrop: React.FC<{ src: string | null; video?: Scene; videoFrame?: number; veil?: number; zoom?: boolean }> = ({ src, video, videoFrame, veil = 0.55, zoom = true }) => {
  const frame = useCurrentFrame();
  const tint = React.useContext(TripTint);
  const { durationInFrames } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: COLOR.background }}>
      {video ? (
        <Freeze frame={videoFrame ?? closingVideoFrame(video)}>
          <Video src={video.src} muted objectFit="cover" style={{ width: "100%", height: "100%", scale: 1.06, filter: "saturate(0.92)" }} />
        </Freeze>
      ) : src && (
        <Img
          src={src}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            scale: zoom ? interpolate(frame, [0, durationInFrames], [1.04, 1.12], clamp) : 1.06,
            filter: "saturate(0.92)",
          }}
        />
      )}
      <AbsoluteFill
        style={{
          background: `linear-gradient(180deg, rgba(255,254,252,${veil + 0.35}) 0%, rgba(255,254,252,${veil}) 30%, rgba(255,254,252,${veil * 0.35}) 55%, rgba(255,254,252,${veil * 0.5}) 78%, rgba(255,254,252,${veil + 0.3}) 100%)`,
        }}
      />
      <PaperTexture />
      {tint && <AbsoluteFill style={{ background: tint, opacity: 0.08 }} />}
      <Img src={staticFile("remori/patterns/kasumi.svg")} style={{ position: "absolute", right: -120, top: 70, width: 470, opacity: 0.55, translate: `${interpolate(frame, [0, durationInFrames], [0, -38], clamp)}px 0` }} />
      <Img src={staticFile("remori/patterns/kasumi.svg")} style={{ position: "absolute", left: -140, bottom: 120, width: 430, opacity: 0.45, scale: "-1 1", translate: `${interpolate(frame, [0, durationInFrames], [0, 30], clamp)}px 0` }} />
    </AbsoluteFill>
  );
};

// CSSの背景画像は読み込みを待たずに書き出す。Imgで待ち、元と同じ256pxで敷き詰める。
const PaperTexture: React.FC = () => {
  const { width, height } = useVideoConfig();
  const columns = Math.ceil(width / 256);
  return <AbsoluteFill style={{ opacity: 0.35, mixBlendMode: "multiply", overflow: "hidden" }}>
    {Array.from({ length: columns * Math.ceil(height / 256) }, (_, i) => <Img key={i} src={staticFile("remori/textures/washi-light.webp")} style={{ position: "absolute", left: (i % columns) * 256, top: Math.floor(i / columns) * 256, width: 256, height: 256 }} />)}
  </AbsoluteFill>;
};

const Lead: React.FC<{ text: string; at?: number; top?: number }> = ({ text, at = 0, top = 150 }) => (
  <div style={{ position: "absolute", top, left: 60, right: 60, textAlign: "center" }}>
    <Rise at={at} style={{ fontFamily: FONT_JA, fontSize: 50, color: COLOR.ink, lineHeight: 1.5, whiteSpace: "pre-line" }}>
      {text}
    </Rise>
    <Divider at={at + 0.2} />
  </div>
);

// 一言の中の言葉に、演出をのせる：色の言葉にはその色の線をすっと引く（覚えている色）、目立たせる言葉には動き（big・beat・soft）
type Mark = { word: string; color: string | null };
type Emphasis = { word: string; style: WordStyle };
const Marked: React.FC<{ text: string; mark?: Mark; emphasis?: Emphasis; at: number }> = ({ text, mark, emphasis, at }) => {
  const frame = useCurrentFrame();
  const ranges: { from: number; to: number; style: React.CSSProperties }[] = [];
  const m = mark?.color ? text.indexOf(mark.word) : -1;
  if (mark?.color && m >= 0) {
    const t = interpolate(frame, [sec(at + 0.35), sec(at + 0.95)], [0, 100], { ...clamp, easing: ease });
    ranges.push({ from: m, to: m + mark.word.length, style: { backgroundImage: `linear-gradient(${mark.color}, ${mark.color})`, backgroundRepeat: "no-repeat", backgroundPosition: "0 90%", backgroundSize: `${t}% 0.42em`, borderRadius: 4 } });
  }
  const e = emphasis && emphasis.style !== "echo" ? text.indexOf(emphasis.word) : -1;
  if (emphasis && e >= 0) {
    const same = ranges.find((r) => r.from === e && r.to === e + emphasis.word.length);
    if (same) same.style = { ...same.style, ...wordMotion(emphasis.style, frame, at) };
    else if (!ranges.some((r) => r.from < e + emphasis.word.length && r.to > e)) ranges.push({ from: e, to: e + emphasis.word.length, style: wordMotion(emphasis.style, frame, at) });
  }
  if (!ranges.length) return <>{text}</>;
  ranges.sort((a, b) => a.from - b.from);
  const parts: React.ReactNode[] = [];
  let at0 = 0;
  ranges.forEach((r, i) => {
    parts.push(text.slice(at0, r.from), <span key={i} style={r.style}>{text.slice(r.from, r.to)}</span>);
    at0 = r.to;
  });
  parts.push(text.slice(at0));
  return <>{parts}</>;
};

// 下の一言（左右に小さな結び）
const NoteBox: React.FC<{ text: string; at?: number; bottom?: number; mark?: Mark; emphasis?: Emphasis }> = ({ text, at = 0, bottom = 150, mark, emphasis }) =>
  text ? (
    <Rise at={at} style={{ position: "absolute", left: 0, right: 0, bottom, display: "flex", justifyContent: "center", alignItems: "center", gap: 18 }}>
      <Knot size={52} />
      <div
        style={{
          fontFamily: FONT_JA,
          fontSize: 42,
          color: COLOR.ink,
          background: "rgba(255,254,252,0.94)",
          border: `3px solid ${COLOR.deepRed}`,
          borderRadius: 22,
          padding: "20px 40px",
          maxWidth: 860,
          lineHeight: 1.45,
          textAlign: "center",
          boxShadow: "0 10px 24px rgba(51,45,43,0.08)",
        }}
      >
        <Marked text={text} mark={mark} emphasis={emphasis} at={at} />
      </div>
      <Knot size={52} />
    </Rise>
  ) : null;

const Opening: React.FC<Pick<DishProps, "title" | "dateText" | "place" | "cover">> = ({ title, dateText, place, cover }) => (
  <AbsoluteFill>
    <Backdrop src={cover} veil={0.5} />
    <Lead text={WORDS.openingLead} at={0.1} top={190} />
    <div style={{ position: "absolute", top: 440, left: 70, right: 70, textAlign: "center" }}>
      <Rise at={0.35} style={{ fontFamily: FONT_JA, fontSize: fitSize(title, 900, 118, 76), color: COLOR.ink, lineHeight: 1.3, lineBreak: "strict", textWrap: "balance" }}>
        {title}
      </Rise>
      <Rise at={0.8} style={{ fontFamily: FONT_LATIN, fontSize: 52, color: COLOR.ink, marginTop: 26, letterSpacing: 2 }}>
        {dateText}
      </Rise>
      {place && (
        <Rise at={1.1} style={{ fontFamily: FONT_JA, fontSize: 46, color: COLOR.ink, marginTop: 14 }}>
          <span style={{ color: COLOR.deepRed }}>●</span> {place}
        </Rise>
      )}
    </div>
    <Remori mood="happy" size={500} at={1.2} style={{ left: 290, bottom: 300 }} />
    <NoteBox text={WORDS.openingNote} at={1.8} />
  </AbsoluteFill>
);

const Frame: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <div
    style={{
      position: "absolute",
      left: 70,
      right: 70,
      top: 370,
      height: 1150,
      borderRadius: 44,
      overflow: "hidden",
      border: "8px solid #fff",
      boxShadow: "0 18px 40px rgba(51,45,43,0.16)",
      background: COLOR.surfaceWarm,
      ...style,
    }}
  >
    {children}
  </div>
);

const SceneView: React.FC<{ scene: Scene; cover: string | null; index: number }> = ({ scene, cover, index }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  // 山場：見出しを変え、写真の背景も山場の写真にして、ゆっくり大きめに寄る。REMORIは思い出す顔
  const peak = !!scene.peak;
  // 覚えている色：写真の色を調べて演出が付いたときだけ、一言を遅らせて色の線を引く（付かなければ、ふつうの場面と同じ）
  const [colored, setColored] = React.useState(false);
  // 時間の流れ（pace）：slow はゆっくり小さく寄る。quick は最初にはっと寄ってから、ふつうに寄る
  const zoomTo = peak ? 1.16 : scene.pace === "slow" ? 1.05 : 1.1;
  const punch = scene.pace === "quick" ? interpolate(frame, [0, 9], [0.14, 0], { ...clamp, easing: ease }) : 0;
  const photoScale = interpolate(frame, [0, durationInFrames], [1, zoomTo], clamp) + punch;
  const captionAt = colored ? COLOR_TO - 0.4 : peak ? 0.9 : 0.5;
  const caption = sceneCaption(scene);
  // 目立たせる言葉：一言の中にあればそこで動かす。なければ（くり返しのときも）写真の上に「」つきで出す
  const style = (scene.wordStyle ?? "big") as WordStyle;
  const inCaption = !!scene.word && style !== "echo" && caption.includes(scene.word);
  return (
    <AbsoluteFill>
      <Backdrop src={peak && scene.kind === "photo" ? scene.src : cover} video={peak && scene.kind === "video" ? scene : undefined} videoFrame={0} veil={0.75} zoom={false} />
      <Lead text={sceneLead(scene)} top={150} />
      <Frame style={albumPlacement(frame, index)}>
        {scene.kind === "photo" && scene.color ? (
          // 覚えている色：その色だけを残し、ほかの色を1.5秒かけて静かに引く。本人の一言は色が残りきるころに出す
          <RememberedColor
            src={scene.src}
            color={scene.color}
            from={sec(COLOR_FROM)}
            to={sec(COLOR_TO)}
            aspect={FRAME_ASPECT}
            onResult={setColored}
            style={{ width: "100%", height: "100%", objectFit: "cover", scale: photoScale }}
          />
        ) : scene.kind === "photo" ? (
          <Img src={scene.src} style={{ width: "100%", height: "100%", objectFit: "cover", scale: photoScale }} />
        ) : (
          <Video src={scene.src} volume={(f) => sceneVolume(f, durationInFrames, peak ? 1 : 0.85)} objectFit="cover" style={{ width: "100%", height: "100%" }} />
        )}
        {peak && <PeakLight />}
        {scene.light && <LightOverlay kind={scene.light} />}
        {scene.word && !inCaption && <WordStamps word={scene.word} style={style} at={captionAt} />}
        {/* 話に出たものの小さな絵（左上）は、10/18 にやめた（社長「左上の笑顔マークとかは、なんか少し変」）。話したことは素材と演出で見せる */}
        {scene.talked && (
          <Rise at={0.45} style={{ position: "absolute", right: 20, top: 20, width: 100, height: 76, display: "grid", placeItems: "center", background: COLOR.surface, borderRadius: 20 }}><Knot size={76} /></Rise>
        )}
      </Frame>
      <Remori mood={scene.remoriMood ?? (peak ? "remember" : index % 2 ? "nod" : "normal")} size={230} at={0.3} style={{ right: 40, top: 1330 }} />
      {scene.remoriLine && <RemoriLine text={scene.remoriLine} at={captionAt + 1.1} />}
      <NoteBox
        text={caption}
        at={captionAt}
        bottom={170}
        mark={colored && scene.colorWord ? { word: scene.colorWord, color: markColor(scene.color) } : undefined}
        emphasis={inCaption ? { word: scene.word!, style } : undefined}
      />
    </AbsoluteFill>
  );
};

const QuoteScene: React.FC<{ quote: string; cover: string | null; video?: Scene }> = ({ quote, cover, video }) => {
  const frame = useCurrentFrame();
  // 1文字ずつ（長さに合わせて1.5〜3.5秒）。出しきってから、REMORIとお礼が出る
  const typing = typingSeconds(quote);
  const shown = Math.floor(interpolate(frame, [sec(0.9), sec(0.9 + typing)], [0, [...quote].length], clamp));
  const after = 0.9 + typing + 0.3;
  return (
    <AbsoluteFill>
      <Backdrop src={cover} video={video} veil={0.62} />
      <Lead text={WORDS.quoteLead} top={170} />
      <Rise
        at={0.5}
        style={{
          position: "absolute",
          top: 560,
          left: 90,
          right: 90,
          padding: "70px 64px 80px",
          background: "rgba(255,255,255,0.96)",
          border: `3px solid ${COLOR.goldSoft}`,
          borderRadius: 40,
          boxShadow: "0 16px 36px rgba(51,45,43,0.12)",
        }}
      >
        <div style={{ fontFamily: FONT_LATIN, fontSize: 130, lineHeight: 0.5, color: COLOR.gold }}>“</div>
        <div style={{ fontFamily: FONT_JA, fontSize: quote.length > 60 ? 44 : quote.length > 30 ? 52 : 62, color: COLOR.ink, lineHeight: 1.6, textAlign: "center", minHeight: 300, ...phrase }}>
          {[...quote].slice(0, shown).join("")}
        </div>
        <div style={{ fontFamily: FONT_LATIN, fontSize: 130, lineHeight: 0.5, color: COLOR.gold, textAlign: "right" }}>”</div>
      </Rise>
      <Remori mood="happy" size={430} at={after} style={{ right: 80, bottom: 120 }} />
      <Rise at={after + 0.4} style={{ position: "absolute", left: 120, bottom: 300, fontFamily: FONT_JA, fontSize: 44, color: COLOR.ink, lineHeight: 1.5, whiteSpace: "pre-line", rotate: "-4deg" }}>
        {WORDS.quoteThanks}
      </Rise>
    </AbsoluteFill>
  );
};

const InsightScene: React.FC<{ label: string; sentence: string; cover: string | null; video?: Scene }> = ({ label, sentence, cover, video }) => (
  <AbsoluteFill>
    <Backdrop src={cover} video={video} veil={0.62} />
    <Lead text={WORDS.insightLead} top={190} />
    <Rise
      at={0.5}
      style={{
        position: "absolute",
        top: 470,
        left: 110,
        right: 110,
        padding: "56px 40px",
        background: "rgba(255,255,255,0.96)",
        border: `5px solid ${COLOR.deepRed}`,
        borderRadius: 60,
        textAlign: "center",
        boxShadow: "0 16px 36px rgba(51,45,43,0.12)",
      }}
    >
      <div style={{ fontFamily: FONT_JA, fontSize: fitSize(label, 690, 100, 60), color: COLOR.ink, lineHeight: 1.3, ...phrase }}>{label}</div>
    </Rise>
    {/* 理由の文も白い枠に黒字（社長 10/13「字が見づらい…枠組みを白に固定してテキストを黒に」） */}
    <Rise
      at={1.6}
      style={{
        position: "absolute",
        top: 800,
        left: 90,
        right: 90,
        padding: "40px 48px",
        background: "rgba(255,255,255,0.96)",
        border: `3px solid ${COLOR.goldSoft}`,
        borderRadius: 36,
        boxShadow: "0 16px 36px rgba(51,45,43,0.12)",
        fontFamily: FONT_JA,
        fontSize: sentence.length > 70 ? 44 : sentence.length > 40 ? 50 : 54,
        color: COLOR.ink,
        lineHeight: 1.7,
        textAlign: "center",
        ...phrase,
      }}
    >
      {sentence}
    </Rise>
    <Remori mood="nod" size={330} at={2.2} style={{ left: 375, bottom: 110 }} />
  </AbsoluteFill>
);

// おわりの本人の一文（残したい理由）。本人の言葉の場面と同じ金の枠と “ ” で、本人の言葉だと分かるようにする。下に振り返った日
const KeepWords: React.FC<{ text: string; date?: string }> = ({ text, date }) => {
  const n = [...text].length;
  const long = n > 45; // 4行になる長さ。下のロゴが画面の端にかからないよう、間とロゴを小さくする
  return (
    <div style={{ position: "absolute", top: 1175, left: 0, right: 0, display: "flex", flexDirection: "column", alignItems: "center" }}>
      <Rise
        at={KEEP_AT}
        style={{
          position: "relative",
          width: 900,
          boxSizing: "border-box",
          padding: "54px 70px",
          background: "rgba(255,255,255,0.96)",
          border: `3px solid ${COLOR.goldSoft}`,
          borderRadius: 36,
          boxShadow: "0 16px 36px rgba(51,45,43,0.12)",
        }}
      >
        <div style={{ position: "absolute", left: 26, top: 30, fontFamily: FONT_LATIN, fontSize: 96, lineHeight: 0.5, color: COLOR.gold }}>“</div>
        <div style={{ fontFamily: FONT_JA, fontSize: n > 45 ? 42 : n > 30 ? 46 : 50, color: COLOR.ink, lineHeight: 1.6, textAlign: "center", ...phrase }}>{text}</div>
        <div style={{ position: "absolute", right: 26, bottom: 4, fontFamily: FONT_LATIN, fontSize: 96, lineHeight: 0.5, color: COLOR.gold }}>”</div>
      </Rise>
      {date && (
        <Rise at={KEEP_AT + 0.3} style={{ marginTop: long ? 14 : 22, fontFamily: FONT_JA, fontSize: 34, color: COLOR.inkMuted }}>
          {WORDS.keepDate(date)}
        </Rise>
      )}
      <Rise at={KEEP_AT + 0.8} style={{ marginTop: long ? 18 : 34, fontFamily: FONT_JA, fontSize: long ? 30 : 34, color: COLOR.inkMuted, letterSpacing: 2 }}>
        {WORDS.brandLine}
      </Rise>
      <Rise at={KEEP_AT + 1.2} style={{ marginTop: long ? 10 : 16 }}>
        <Img src={staticFile("remori/brand/logo.webp")} style={{ width: long ? 280 : 340 }} />
      </Rise>
    </div>
  );
};

// おわり：本人の「残したい理由」があれば、決まった結びの言葉をそれに置きかえる（ピーク・エンド。依頼1015_02、Codexの意見 C2）
const Ending: React.FC<{ scenes: Scene[]; cover: string | null; video?: Scene; keepQuote?: string; keepDate?: string }> = ({ scenes, cover, video, keepQuote, keepDate }) => {
  const frame = useCurrentFrame();
  const keep = keepQuote?.trim();
  return (
    <AbsoluteFill>
      <Backdrop src={cover} video={video} veil={0.8} zoom={false} />
      <div style={{ opacity: frame < sec(BINDING.leadAt) ? 0 : 1 }}>
        <Lead text={WORDS.endingLead} at={BINDING.leadAt} top={200} />
      </div>
      <Remori mood="book" size={600} at={0} style={{ left: 240, top: 520 }} />
      <PhotosIntoBook scenes={scenes} />
      <BindingThread />
      {keep ? (
        <KeepWords text={keep} date={keepDate} />
      ) : (
        <>
          <Rise at={BINDING.keepAt} style={{ position: "absolute", top: 1270, left: 0, right: 0, textAlign: "center", fontFamily: FONT_JA, fontSize: 44, color: COLOR.ink, letterSpacing: 3 }}>
            {WORDS.brandLine}
          </Rise>
          <Rise at={BINDING.keepAt + 0.4} style={{ position: "absolute", top: 1360, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
            <Img src={staticFile("remori/brand/logo.webp")} style={{ width: 560 }} />
          </Rise>
          <Rise at={BINDING.keepAt + 0.8} style={{ position: "absolute", bottom: 160, left: 0, right: 0, textAlign: "center", fontFamily: FONT_JA, fontSize: 38, color: COLOR.inkMuted }}>
            {WORDS.endingBye}
          </Rise>
        </>
      )}
    </AbsoluteFill>
  );
};

const DishContent: React.FC<DishProps> = (props) => {
  if (props.edit) return <ThreeArrows edit={props.edit} />;
  const seg = segmentFrames(props);
  const scenes = selectedScenes(props.scenes);
  const cover = props.cover ?? scenes.find((s) => s.kind === "photo")?.src ?? null;
  // 山場の写真が、本人の言葉・この旅のあなた・おわりの背景に残る（山場 → 本人の言葉を1つの流れに見せる）
  const peak = scenes.find((s) => s.peak);
  const closing = peak?.kind === "photo" ? peak.src : props.closingCover ?? cover;
  const closingVideo = peak?.kind === "video" ? peak : undefined;
  const t = linearTiming({ durationInFrames: TRANSITION_FRAMES });
  const items: React.ReactNode[] = [];
  items.push(
    <TransitionSeries.Sequence key="open" durationInFrames={seg[0]}>
      <Opening title={props.title} dateText={props.dateText} place={props.place} cover={cover} />
    </TransitionSeries.Sequence>,
  );
  scenes.forEach((scene, i) => {
    items.push(<TransitionSeries.Transition key={`t${i}`} presentation={memoryTransition(i)} timing={t} />);
    items.push(
      <TransitionSeries.Sequence key={`s${i}`} durationInFrames={seg[1 + i]}>
        <SceneView scene={scene} cover={cover} index={i} />
      </TransitionSeries.Sequence>,
    );
  });
  let next = scenes.length + 1;
  if (props.quote.trim()) {
    items.push(<TransitionSeries.Transition key="tq" presentation={memoryTransition(scenes.length)} timing={t} />);
    items.push(
      <TransitionSeries.Sequence key="quote" durationInFrames={seg[next++]}>
        <QuoteScene quote={props.quote} cover={closing} video={closingVideo} />
      </TransitionSeries.Sequence>,
    );
  }
  items.push(<TransitionSeries.Transition key="ti" presentation={memoryTransition(next - 1)} timing={t} />);
  items.push(
    <TransitionSeries.Sequence key="insight" durationInFrames={seg[next++]}>
      <InsightScene label={props.insightLabel} sentence={props.insightSentence} cover={closing} video={closingVideo} />
    </TransitionSeries.Sequence>,
  );
  items.push(<TransitionSeries.Transition key="te" presentation={memoryTransition(next - 1)} timing={t} />);
  items.push(
    <TransitionSeries.Sequence key="end" durationInFrames={seg[next]}>
      <Ending scenes={scenes} cover={closing} video={closingVideo} keepQuote={props.keepQuote} keepDate={props.keepDate} />
    </TransitionSeries.Sequence>,
  );
  return (
    <AbsoluteFill lang="ja" style={{ background: COLOR.background, fontFamily: FONT_JA }}>
      <TripTint.Provider value={tripTint(props.tripColor)}><TransitionSeries>{items}</TransitionSeries></TripTint.Provider>
    </AbsoluteFill>
  );
};

// 旧構成・v1・v2すべてが、この出口を通る。個々の素材や引用の有無には依存させない。
export const Dish: React.FC<DishProps> = (props) => {
  const { fps } = useVideoConfig();
  const content = contentFrames(props), total = totalFrames(props);
  const edit = props.edit;
  const musicEdit = edit?.version === 2 ? { ...edit, duration: total / fps } : undefined;
  return <AbsoluteFill>
    <Sequence durationInFrames={content} name="思い出"><DishContent {...props} /></Sequence>
    <Sequence from={content} durationInFrames={total - content} name="埋もれる思い出の お守り"><BrandEnding /></Sequence>
    {edit?.music && musicEdit && <Audio src={staticFile(edit.music.file)} durationInFrames={total} volume={f => musicVolumeAt(musicEdit, f / fps)} />}
  </AbsoluteFill>;
};
