import React, { useState } from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { EditShot } from '../edit-plan.mjs';
import { COLOR } from './theme';
import { MemoryFrame } from './MemoryFrame';
import { BookSurface } from './BookSurface';
import { CloudFlow } from './CloudFlow';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
// 結びは1枚を長く止めず、本人が選んだ実物を見返す。選んだ短い動画区間も動かすが、原音は重ね直さない。
export const MemoryAlbum: React.FC<{ shots: EditShot[]; anchor: EditShot; start: number; reserved: number; cloudBottom: number; cloudDuration: number }> = ({ shots, anchor, start, reserved, cloudBottom, cloudDuration }) => {
  const frame = useCurrentFrame(), { fps } = useVideoConfig();
  const [frameSize, setFrameSize] = useState<{ width: number; height: number } | null>(null);
  const seen = new Set<string>();
  const sources = shots.filter(s => {
    if (!s.src || s.presentation || seen.has(s.mediaId)) return false;
    seen.add(s.mediaId); return true;
  });
  const others = sources.filter(s => s.mediaId !== anchor.mediaId);
  const chosen = sources.find(s => s.mediaId === anchor.mediaId) ?? anchor;
  // 短い結びでも、本人が選んだ主役へ戻る。素材数が多いほど主役が後回しになる並びにしない。
  const pool = others.length ? [others[0], chosen, ...others.slice(1)] : [chosen];
  const seconds = Math.max(0, frame / fps - start);
  const index = Math.floor(seconds / 2.4) % pool.length;
  const entrance = interpolate(seconds % 2.4, [0, .55], [0, 1], clamp);
  const glance = interpolate(seconds % 2.4, [.55, 2.4], [0, 1], clamp);
  const height = Math.max(360, 1920 - reserved - 240);
  const single = pool.length === 1;
  const shown = single ? [pool[0]] : [pool[(index + pool.length - 1) % pool.length], pool[index]];
  return <AbsoluteFill data-review-album style={{ background: COLOR.surfaceWarm, overflow: 'hidden' }}>
    <BookSurface />
    <CloudFlow frame={frameSize ? { ...frameSize, left: (1080 - frameSize.width) / 2, top: 142 + (height - frameSize.height) / 2 } : null}
      top={124} bottom={cloudBottom} index={index + 2} seconds={single ? seconds : seconds % 2.4} duration={single ? cloudDuration : 2.4} quiet />
    <div style={{ position: 'absolute', top: 56, left: 64, color: COLOR.inkMuted, fontSize: 48, lineHeight: 1.35 }}>選んだ場面を、もう一度</div>
    {shown.map((shot, layer) => {
      const active = single || layer === 1;
      const x = single ? 0 : active ? (1 - entrance) * 920 : -entrance * 420;
      const scale = single ? interpolate(seconds, [0, Math.max(2.4, anchor.duration)], [.94, 1], clamp) : active ? .94 + entrance * .04 + glance * .02 : .98 - entrance * .12;
      return <div key={`${index}:${layer}`} data-review-album-source={shot.mediaId} style={{ position: 'absolute', top: 142, left: 48, width: 984, height,
        display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: active ? 1 : 1 - entrance * .7,
        transform: `translateX(${x}px) rotate(${single ? 0 : active ? (1 - entrance) * 8 : -entrance * 8}deg) scale(${scale})` }}>
        <MemoryFrame key={`${shot.mediaId}:${shot.src}`} shot={shot} maxWidth={984} maxHeight={height} still replaySeconds={single ? seconds : seconds % 2.4 + (active ? 0 : 2.4)} onSize={active ? setFrameSize : undefined} />
      </div>;
    })}
  </AbsoluteFill>;
};
