import React from 'react';
import { Img, interpolate, staticFile } from 'remotion';
import { CLOUD_ART, type CloudSide } from '../cloud-placement.mjs';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// 納品画像の色・形・透過はそのまま。背景の流れとロゴの結びで同じ原画を使う。
export const GoldCloudArt: React.FC<{ width: number; style?: React.CSSProperties }> = ({ width, style }) => {
  const scale = width / CLOUD_ART.width;
  return <div aria-hidden style={{ position: 'absolute', width, height: CLOUD_ART.height * scale, overflow: 'hidden', pointerEvents: 'none', ...style }}>
    <Img src={staticFile('remori/book/gold-cloud.png')} style={{ position: 'absolute', left: -CLOUD_ART.x * scale, top: -CLOUD_ART.y * scale, width: CLOUD_ART.size * scale, height: CLOUD_ART.size * scale }} />
  </div>;
};

// デザイン部の原画をそのまま使う。一度だけ短く流し、浮遊や拡縮を繰り返さない。
export const GoldCloud: React.FC<{ width: number; seconds: number; duration: number; side: CloudSide; style?: React.CSSProperties }> = ({ width, seconds, duration, side, style }) => {
  const enter = interpolate(seconds, [.65, 1.05], [0, 1], clamp);
  const leave = interpolate(seconds, [duration - .4, duration], [1, 0], clamp);
  const drift = interpolate(seconds, [.65, Math.max(1.06, duration - .4)], side === 'left' ? [12, 0] : [0, 12], clamp);
  return <GoldCloudArt width={width} style={{ opacity: .95 * enter * leave, transform: `translateX(${drift}px)`, ...style }} />;
};
