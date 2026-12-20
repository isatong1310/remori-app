import React, { useState } from 'react';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import type { EditPlan, EditShot, EditText } from '../edit-plan.mjs';
import { COLOR, FONT_JA, FONT_LATIN } from './theme';
import { PeakLight } from './Motion';
import { captionLines, sceneHeadingLayout } from '../text-layout.mjs';
import { remoriPerformance } from '../remori-performance.mjs';
import { visualShots } from '../visual-runs.mjs';
import { PhotoFan, RemoriScene } from './RemoriScene';
import { MemoryAlbum } from './MemoryAlbum';
import { MemoryFrame } from './MemoryFrame';
import { SceneSounds } from './SceneSounds';
import { BOOK, BookEdges, BookKnot, BookSurface } from './BookSurface';
import { CloudFlow } from './CloudFlow';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const size = (text: string, max: number, capacity: number) => Math.min(max, Math.max(32, max * Math.sqrt(capacity / Math.max(capacity, [...text].length))));
const registrationLayout = (opening: EditPlan['opening']) => {
  const title = captionLines(opening.title, 952, size(opening.title, 86, 17));
  const details = (['who', 'where', 'when'] as const).filter(key => opening[key]).map(key => ({ key, ...captionLines(opening[key], 952, key === 'when' ? 36 : 42) }));
  return { title, details, height: 60 + 33 + title.lines.length * title.fontSize * 1.3 + 20 + details.reduce((sum, detail) => sum + detail.lines.length * detail.fontSize * 1.45 + 8, 0) + 40 };
};
const wordSpace = (text: string, kind: EditText['kind'] | 'speech', label = '', part = 0, parts = 1) => {
  const layout = captionLines(`「${text}」`, 952, kind === 'insight' ? 70 : 66);
  return Math.max(390, 84 + 64 + layout.lines.length * layout.fontSize * 1.4 + (kind === 'insight' && label && label !== text && part === 0 ? 62 : 0) + (parts > 1 ? 57 : 0) + 44);
};

const ImageCut: React.FC<{ shot: EditShot; wordsAt?: number; reserved: number; showLabel: boolean; openingSpace: number; openingUntil: number; cloudIndex: number; cloudBottom: number }> = ({ shot, wordsAt, reserved, showLabel, openingSpace, openingUntil, cloudIndex, cloudBottom }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const [frameSize, setFrameSize] = useState<{ width: number; height: number } | null>(null);
  const frames = Math.max(1, Math.round(shot.duration * fps));
  const drift = shot.motion === 'left' ? -1 : shot.motion === 'right' ? 1 : 0;
  const arrival = interpolate(f, [0, shot.peak ? 24 : 12], [1, 0], clamp);
  const wordLayout = wordsAt === undefined ? 0 : interpolate(f, [Math.max(0, wordsAt * fps - 8), Math.max(1, wordsAt * fps)], [0, 1], clamp);
  const openingLayout = openingSpace ? interpolate(f, [openingUntil * fps, openingUntil * fps + 10], [1, 0], clamp) : 0;
  const heading = sceneHeadingLayout(shot);
  // 8コマ後に本人の言葉が出る場面で、見出しを一瞬だけ点滅させない。
  const showHeading = showLabel && (wordsAt === undefined || wordsAt >= 1.2);
  const sceneTop = (wordsAt === undefined || wordsAt >= 1.2) && (shot.readingLabel || shot.dateLabel || shot.selectionIds?.length) ? heading.height : 90;
  const top = sceneTop + (openingSpace - sceneTop) * openingLayout;
  const height = Math.max(120, 1920 - top - reserved - 100);
  const reading = wordsAt !== undefined || !!shot.reflection;
  const readingMotion = interpolate(f, [0, Math.max(1, frames * .42), Math.max(2, frames - 1)], [.94, 1, .96], clamp);
  const cloudTop = Math.max(top, showHeading ? heading.height : 0);
  return <AbsoluteFill data-review-shot={shot.mediaId} data-review-motion={shot.motion} data-review-peak={shot.peak} style={{ background: COLOR.surfaceWarm, overflow: 'hidden' }}>
    <BookSurface />
    <CloudFlow frame={frameSize ? { ...frameSize, left: (1080 - frameSize.width) / 2, top: top + (height - frameSize.height) / 2 } : null}
      top={cloudTop} bottom={cloudBottom} index={cloudIndex} seconds={f / fps} duration={frames / fps} quiet={reading || openingSpace > 0 && f / fps < openingUntil} />
    <div style={{ position: 'absolute', top, left: 48, width: 984, height, display: 'flex', justifyContent: 'center', alignItems: 'center',
      scale: shot.kind === 'video' ? 1 : (reading ? readingMotion : interpolate(f, [0, Math.max(1, frames - 1)], shot.motion === 'out' ? [1, .97] : [.97, 1], clamp)) * (shot.peak && !shot.reflection ? 1 - arrival * .14 : 1),
      rotate: shot.kind === 'photo' && !shot.reflection ? `${arrival * (drift || 1) * (shot.peak ? -2.4 : 1.4)}deg` : undefined,
      translate: `${shot.kind === 'photo' && !shot.reflection ? arrival * (shot.peak ? 0 : (drift || 1) * 90) : 0}px ${shot.kind === 'photo' && !shot.reflection ? arrival * (shot.peak ? 70 : 0) : 0}px` }}>
      <MemoryFrame key={`${shot.mediaId}:${shot.src}`} shot={shot} maxWidth={984} maxHeight={height} onSize={setFrameSize} />
    </div>
    {(shot.peak || shot.emphasis) && !shot.reflection && <PeakLight />}
    {!wordLayout && showHeading && (shot.readingLabel || shot.dateLabel || shot.selectionIds?.length) && <div data-review-scene-heading style={{ position: 'absolute', top: 54, left: 54, right: 54, color: COLOR.ink }}>
      {heading.chosen && <div style={{ fontSize: 38, lineHeight: '46px', marginBottom: 8, color: COLOR.inkMuted }}>きみが選んだ場面</div>}
      {!!shot.readingLabel && <div style={{ fontSize: heading.label.fontSize, fontWeight: 700, lineHeight: 1.25, borderLeft: `4px solid ${COLOR.deepRed}`, paddingLeft: 18 }}>
        {heading.label.lines.map((line, i) => <div key={i} style={{ whiteSpace: 'pre-wrap' }}>{line}</div>)}
      </div>}
      {!!shot.dateLabel && <div style={{ marginTop: shot.readingLabel ? 12 : 0, fontFamily: FONT_LATIN, fontSize: 38, lineHeight: '46px', color: COLOR.inkMuted }}>{shot.dateLabel}</div>}
    </div>}
  </AbsoluteFill>;
};

const Words: React.FC<{ text: string; kind: EditText['kind'] | 'speech'; label?: string; part?: number; parts?: number }> = ({ text, kind, label, part = 0, parts = 1 }) => {
  const insight = kind === 'insight';
  const quoted = kind === 'owner' || kind === 'keep';
  const display = quoted ? `${part === 0 ? '「' : ''}${text}${part === parts - 1 ? '」' : ''}` : text;
  const layout = captionLines(display, 952, insight ? 70 : 66);
  const height = wordSpace(text, kind, label, part, parts);
  return <AbsoluteFill data-review-caption={kind} style={{ top: 'auto', height, background: BOOK.back, color: COLOR.ink, boxShadow: '0 -12px 32px #44332612' }}>
    <BookSurface decoration="none" edges={false} />
    <BookEdges sides={false} thickness={6} />
    <div style={{ position: 'absolute', left: 64, right: 64, bottom: 84 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, color: COLOR.inkMuted, fontSize: 36, lineHeight: 1.3, marginBottom: 18 }}><BookKnot width={38} />{kind === 'speech' ? '動画の中の声' : insight ? 'いっしょに確かめたこと' : kind === 'keep' ? '残しておきたい言葉' : '話してくれたこと'}</div>
      {insight && label && label !== text && part === 0 && <div style={{ fontSize: 40, lineHeight: 1.2, marginBottom: 14, color: COLOR.inkMuted }}>{label}</div>}
      <div style={{ fontSize: layout.fontSize, fontWeight: 700, lineHeight: 1.4 }}>
        {layout.lines.map((line, index) => <div key={index} data-review-line={index} style={{ whiteSpace: 'pre-wrap', overflowWrap: [...line].length * layout.fontSize > layout.width ? 'anywhere' : 'normal' }}>{line}</div>)}
      </div>
      {parts > 1 && <div style={{ marginTop: 18, fontFamily: FONT_LATIN, fontSize: 32, lineHeight: 1.2, opacity: .7 }}>{part + 1} / {parts}</div>}
    </div>
  </AbsoluteFill>;
};

const Registration: React.FC<{ opening: EditPlan['opening']; shots: EditShot[]; showFan: boolean }> = ({ opening, shots, showFan }) => {
  const f = useCurrentFrame();
  const { title, details } = registrationLayout(opening);
  return <AbsoluteFill data-review-opening="registration" style={{ padding: '60px 64px 0', color: COLOR.ink }}>
    <div style={{ translate: `0 ${interpolate(f, [0, 12], [24, 0], clamp)}px` }}>
      <div style={{ height: 33 }}><BookKnot width={48} style={{ display: 'block' }} /></div>
      <div data-review-caption="title" style={{ fontSize: title.fontSize, lineHeight: 1.3, marginBottom: 20 }}>{title.lines.map((line, index) => <div key={index} style={{ overflowWrap: 'anywhere' }}>{line}</div>)}</div>
      {details.map(detail => <div key={detail.key} data-review-caption={detail.key} style={{ fontSize: detail.fontSize, lineHeight: 1.45, marginTop: 8, color: COLOR.inkMuted }}>{detail.lines.map((line, index) => <div key={index} style={{ overflowWrap: 'anywhere' }}>{line}</div>)}</div>)}
    </div>
    {showFan && <PhotoFan shots={shots} duration={opening.duration} />}
  </AbsoluteFill>;
};

const Companion: React.FC<{ edit: EditPlan; wordHeight: number; laneHeight: number; albumStart: number }> = ({ edit, wordHeight, laneHeight, albumStart }) => {
  const frame = useCurrentFrame(), { fps } = useVideoConfig();
  const cue = edit.remori.find(c => frame >= Math.round(c.at * fps) && frame < Math.round((c.at + c.duration) * fps));
  if (!cue) return null;
  // 極端に長い登録情報がある導入だけは、文字と元写真を優先する。
  if (frame < edit.opening.duration * fps && registrationLayout(edit.opening).height > 1000) return null;
  if (cue.activity && cue.mediaId && cue.evidenceId) return <RemoriScene cue={cue} activity={cue.activity} bottom={wordHeight + 40} laneHeight={laneHeight || undefined}><SceneSounds edit={edit} cue={cue}/></RemoriScene>;
  if (frame < Math.round(edit.opening.duration * fps)) return null;
  const text = [...edit.texts ?? [], ...edit.captions].some(t => t.at < cue.at + cue.duration && t.at + t.duration > cue.at);
  const albumTime = frame / fps - albumStart;
  const page = Math.floor(Math.max(0, albumTime) / 2.4);
  const action = albumTime >= 0 ? (['guide', 'peek', 'tie'] as const)[page % 3] : cue.action;
  const local = albumTime >= 0 ? Math.round((albumTime % 2.4) * fps) : frame - Math.round(cue.at * fps);
  const performance = remoriPerformance({ action, frame: local, fps, duration: albumTime >= 0 ? 2.4 : cue.duration, index: edit.remori.indexOf(cue), words: !!text, pace: edit.preferences?.pace });
  const { angle, scale, pose, progress, thread } = performance;
  const width = 300, height = 300, x = 700;
  const floor = wordHeight ? 1920 - wordHeight - 26 : 1830;
  const opacity = albumTime >= 0 ? 1 : interpolate(progress, [0, .08, .9, 1], [0, 1, 1, 0], clamp);
  return <AbsoluteFill style={{ opacity, pointerEvents: 'none', clipPath: laneHeight ? `inset(${1920 - wordHeight - 40 - laneHeight}px 0 ${wordHeight + 8}px)` : undefined }}>
    <div style={{ position: 'absolute', left: x + 34, top: floor - 13, width: width - 68, height: 15, borderRadius: '50%', background: '#332d2b24' }} />
    {thread && <svg viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
      <path d={`M64 ${floor - 32} C270 ${floor - 76} 560 ${floor + 22} 850 ${floor - 20}`} fill="none" stroke={COLOR.brandRed} strokeWidth="4" strokeLinecap="round" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - Math.min(1, progress * 1.8)} />
    </svg>}
    <Img data-review-remori={cue.action} data-review-pose={pose} src={staticFile(`remori/characters/${pose}.webp`)} style={{ position: 'absolute', left: x, top: floor - height, width, height, objectFit: 'contain', rotate: `${angle}deg`, scale,
      filter: 'drop-shadow(0 8px 16px rgba(0,0,0,.2))' }} />
  </AbsoluteFill>;
};

export const Turnaround: React.FC<{ edit: EditPlan }> = ({ edit }) => {
  const frame = useCurrentFrame(), { fps } = useVideoConfig();
  const seconds = frame / fps, at = (n: number) => Math.round(n * fps), duration = (n: number) => Math.max(1, at(n));
  const shots = visualShots(edit.shots);
  const shot = shots.find(s => frame >= at(s.at) && frame < at(s.at + s.duration));
  const text = edit.texts?.find(c => frame >= at(c.at) && frame < at(c.at + c.duration));
  const speech = edit.captions.find(c => frame >= at(c.at) && frame < at(c.at + c.duration));
  const legacyEnding = !edit.texts && frame >= at(edit.ending.at) ? edit.ending.text : '';
  const words = speech?.text || text?.text || legacyEnding || shot?.caption || '';
  const currentKind = speech ? 'speech' : text?.kind ?? (legacyEnding ? 'keep' : 'owner');
  const currentWordHeight = words ? wordSpace(words, currentKind, text?.label, text?.part, text?.parts) : 0;
  // 導入に動作があれば、その導入は一つの演出にする。途中から扇を出さない。
  const openingActivity = edit.remori.some(c => c.activity && c.at < edit.opening.duration && c.at + c.duration > 0);
  // 言葉の表示前後にも同じ配置を保ち、ページの切替で素材が跳ねないようにする。
  const wordsAt = (s: EditShot) => {
    const starts = [...edit.texts ?? [], ...edit.captions].filter(c => c.at < s.at + s.duration && c.at + c.duration > s.at).map(c => Math.max(0, c.at - s.at));
    return s.caption ? 0 : starts.length ? Math.min(...starts) : undefined;
  };
  // 人物がいない写真でも、水面や建物が主役。演出は写真の下に収め、元の画面を隠さない。
  const textSpace = (s: EditShot) => {
    const overlaps = (c: { at: number; duration: number }) => c.at < s.at + s.duration && c.at + c.duration > s.at;
    const legacySpace = !edit.texts && edit.ending.text && overlaps(edit.ending) ? wordSpace(edit.ending.text, 'keep') : 0;
    const space = Math.max(legacySpace, s.caption ? wordSpace(s.caption, 'owner') : 0, ...[...edit.texts ?? [], ...edit.captions].filter(overlaps).map(c => wordSpace(c.text, c.kind, 'label' in c ? c.label : '', 'part' in c ? c.part : 0, 'parts' in c ? c.parts : 1)));
    return space;
  };
  const laneFor = (s: EditShot) => edit.remori.some(c => c.activity && c.at < s.at + s.duration && c.at + c.duration > s.at) ? 500 : 320;
  const reserved = (s: EditShot) => textSpace(s) + laneFor(s);
  const albumStart = edit.shots.find(s => s.presentation === 'album')?.at ?? edit.duration;
  const album = shot?.presentation === 'album';
  return <AbsoluteFill lang="ja" data-review-edit="turnaround-v2" style={{ background: '#24212e', fontFamily: FONT_JA, overflow: 'hidden' }}>
    {album && shot ? <MemoryAlbum shots={edit.shots} anchor={shot} start={albumStart} reserved={reserved(shot)} cloudDuration={edit.duration - albumStart} cloudBottom={1920 - textSpace(shot) - 64} /> : shots.map((s, i) => <Sequence key={i} from={at(s.at)} durationInFrames={duration(s.duration)} name={`${s.kind}:${s.mediaId}`}><ImageCut shot={s} wordsAt={wordsAt(s)} reserved={reserved(s)} showLabel={seconds >= edit.opening.duration} openingSpace={s.at < edit.opening.duration ? registrationLayout(edit.opening).height : 0} openingUntil={Math.max(0, edit.opening.duration - s.at)} cloudIndex={i} cloudBottom={1920 - textSpace(s) - 64} /></Sequence>)}
    <Sequence durationInFrames={duration(edit.opening.duration)} name="登録した思い出"><Registration opening={edit.opening} shots={shots} showFan={!openingActivity && shots[0]?.allowArtOverlap === true && registrationLayout(edit.opening).height <= 1000} /></Sequence>
    {words && (speech || seconds >= edit.opening.duration) && <Words text={words} kind={currentKind} label={text?.label} part={text?.part} parts={text?.parts} />}
    <Companion edit={edit} wordHeight={Math.max(currentWordHeight, shot ? textSpace(shot) : 0)} laneHeight={shot ? laneFor(shot) : 380} albumStart={albumStart} />
    {edit.audio.map((a, i) => a.src && <Sequence key={i} from={at(a.at)} durationInFrames={duration(a.to - a.from)} layout="none" name="撮ったときの音"><Audio src={a.src} trimBefore={at(a.from)} durationInFrames={duration(a.to - a.from)} volume={a.volume} /></Sequence>)}
  </AbsoluteFill>;
};
