import React, { useState } from 'react';
import { Img, getStaticFiles, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import type { EditShot, RemoriCue } from '../edit-plan.mjs';
import type { Activity } from '../activity.mjs';
import { sceneAsset, scenePerformance } from '../scene-assets.mjs';
import { BOOK } from './BookSurface';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const paper = BOOK.paper;
const Character: React.FC<{ pose?: string; style?: React.CSSProperties }> = ({ pose = 'normal', style }) =>
  <Img src={staticFile(`remori/characters/${pose}.webp`)} style={{ position: 'absolute', width: 154, height: 154, objectFit: 'contain', ...style }} />;

// 確かに写っている対象への、REMORIの絵による反応。本人の行動や気持ちを文字では語らない。
// デザイン部の透過PNGを直接重ねる。未着・壊れた絵は、既存本体の反応でつなぐ。
export const RemoriScene: React.FC<{ cue: RemoriCue; activity: Activity; bottom: number; laneHeight?: number; children?: React.ReactNode }> = ({ cue, activity, bottom, laneHeight, children }) => {
  const [failed, setFailed] = useState<string | null>(null);
  const frame = useCurrentFrame(), { fps } = useVideoConfig();
  const elapsed = Math.max(0, frame - Math.round(cue.at * fps));
  const progress = Math.min(1, elapsed / Math.max(1, cue.duration * fps));
  const opacity = interpolate(progress, [0, .05, .88, 1], [0, 1, 1, 0], clamp);
  const asset = sceneAsset(activity, getStaticFiles());
  const illustrated = !!asset && failed !== asset;
  const motion = scenePerformance(activity, progress, illustrated);
  const width = illustrated ? 620 : 440;
  return <div data-review-remori-activity={activity} data-review-evidence={cue.evidenceId} data-review-scene-art={illustrated ? 'delivered' : 'existing-character'} data-review-separated={!!laneHeight} style={{ position: 'absolute', left: 0, bottom, width: 1080, height: laneHeight ?? 760, opacity, pointerEvents: 'none', clipPath: laneHeight ? 'inset(0)' : 'inset(-960px 0 0)' }}>
    <div style={{ position: 'absolute', left: 0, bottom: 0, width: 1080, height: 760, transform: laneHeight ? `scale(${laneHeight / 760})` : undefined, transformOrigin: '50% 100%' }}>
    <Img key={illustrated ? asset : motion.pose} src={staticFile(illustrated ? asset! : `remori/characters/${motion.pose}.webp`)}
      maxRetries={0} onError={illustrated ? () => setFailed(asset) : undefined}
      style={{ position: 'absolute', left: (1080 - width) / 2, top: 710 - width, width, height: width, objectFit: 'contain',
        transform: `translate(${motion.x}px,${motion.y}px) rotate(${motion.angle}deg) scale(${motion.scale})`, transformOrigin: motion.origin }} />
    </div>
    {illustrated && children}
  </div>;
};

// 参考Vlogと同じく、選んだ実物の写真が開く。新しい写真や想像上の場面は作らない。
export const PhotoFan: React.FC<{ shots: EditShot[]; duration: number }> = ({ shots, duration }) => {
  const frame = useCurrentFrame(), { fps } = useVideoConfig();
  // 扇の手前にも本体が出るため、後続のカードも人物がいないと確かめた写真だけにする。
  const available = shots.filter((shot, index) => shot.kind === 'photo' && shot.allowArtOverlap === true && shot.src && shots.findIndex(s => s.mediaId === shot.mediaId) === index);
  const chosen = available.find(shot => shot.peak && shot.selectionIds?.length) ?? available.find(shot => shot.selectionIds?.length);
  const photos = available.slice(0, 5);
  if (chosen && !photos.includes(chosen)) photos[photos.length - 1] = chosen;
  if (!photos.length) return null;
  const progress = frame / Math.max(1, duration * fps);
  const opacity = interpolate(progress, [0, .07, .9, 1], [0, 1, 1, 0], clamp);
  const spread = interpolate(progress, [.05, .38], [0, 1], clamp);
  const gather = chosen ? interpolate(progress, [.58, .84], [0, 1], clamp) : 0;
  const open = spread * (1 - gather);
  return <div data-review-photo-fan style={{ position: 'absolute', left: 70, right: 70, bottom: 180, height: 550, opacity }}>
    {photos.map((shot, index) => {
      const offset = index - (photos.length - 1) / 2;
      return <div key={shot.mediaId} style={{ position: 'absolute', width: 236, height: 300, left: 340 + offset * 145 * open, top: 96 + Math.abs(offset) * 32 * open,
        zIndex: chosen === shot ? photos.length : index, opacity: chosen && chosen !== shot ? 1 - gather : 1,
        transform: `rotate(${offset * 12 * open}deg) scale(${chosen === shot ? 1 + gather * .16 : 1})`, transformOrigin: '50% 120%', background: paper, border: `10px solid ${BOOK.edge}`, boxShadow: '0 8px 22px #1f1c2b33' }}>
        <Img src={shot.src!} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
      </div>;
    })}
    <Character pose={gather > .6 ? 'cherish' : spread > .7 ? 'remember' : 'normal'} style={{ right: 0, bottom: 0, width: 212, height: 212, zIndex: photos.length + 1 }} />
  </div>;
};
