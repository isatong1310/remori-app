import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { COLOR, FONT_JA } from './theme';
import { BookSurface } from './BookSurface';
import { GoldCloud } from './GoldCloud';
import { BRAND_ENDING_SECONDS } from '../film-timing.mjs';

// 本人の言葉の後に必ず置く、全形式共通の結び。コピーもロゴも別の言葉で置き換えない。
export const BrandEnding: React.FC = () => {
  const frame = useCurrentFrame(), { fps } = useVideoConfig();
  const reveal = interpolate(frame, [0, fps * .45], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <AbsoluteFill lang="ja" data-review-brand-ending style={{ background: COLOR.surfaceWarm, justifyContent: 'center', alignItems: 'center', fontFamily: FONT_JA }}>
    <BookSurface decoration="ending" />
    <GoldCloud width={310} seconds={frame / fps} duration={BRAND_ENDING_SECONDS} side="right" style={{ left: 640, top: 430 }} />
    <div style={{ position: 'relative', width: 900, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 54, opacity: reveal, transform: `translateY(${(1 - reveal) * 18}px)` }}>
      <div data-review-brand-copy style={{ fontSize: 55, fontWeight: 700, lineHeight: 1.5, color: COLOR.ink, whiteSpace: 'nowrap', letterSpacing: 2 }}>埋もれる思い出の お守り</div>
      <Img data-review-brand-logo src={staticFile('remori/brand/logo.webp')} style={{ width: 760, height: 'auto', objectFit: 'contain' }} />
    </div>
  </AbsoluteFill>;
};
