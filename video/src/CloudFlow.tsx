import React from 'react';
import { cloudLayout, cloudPhase, cloudPosition, type CloudFrame } from '../cloud-placement.mjs';
import { GoldCloudArt } from './GoldCloud';

// 本の紙の上、写真・文字・REMORIの後ろ。見出しと登録情報の高さは最初から空ける。
export const CloudFlow: React.FC<{ frame: CloudFrame | null; top: number; bottom: number; index: number; seconds: number; duration: number; quiet?: boolean }> = ({ frame, top, bottom, index, seconds, duration, quiet }) => {
  if (!frame) return null;
  const phase = cloudPhase(seconds, duration);
  const tracks = cloudLayout({ frame, top, bottom, index: index + phase.pass, quiet });
  return <div aria-hidden data-review-cloud-flow style={{ position: 'absolute', inset: 0, pointerEvents: 'none', clipPath: `inset(${top}px 8px ${Math.max(0, 1920 - bottom)}px)`, overflow: 'hidden' }}>
    {tracks.map((track, i) => {
      const { width, ...style } = cloudPosition(track, phase.seconds, phase.duration);
      return <GoldCloudArt key={i} width={width} style={style} />;
    })}
  </div>;
};
