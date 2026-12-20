import React from 'react';
import { AbsoluteFill, Img, staticFile } from 'remotion';

// アプリの本と同じ実素材・色。mobile/assets/remori/book-open/から無加工で同梱する。
// 雲や結びをコードで描かず、紙と金茶の縁、納品済みの青海波を使う。
export const BOOK = { paper: '#fffdf8', back: '#f3ebdc', edge: '#d2bb93', brown: '#af9468' };

export const BookEdges: React.FC<{ thickness?: number; sides?: boolean }> = ({ thickness = 8, sides = true }) => <AbsoluteFill aria-hidden style={{ pointerEvents: 'none' }}>
  {sides && <>
    <Img src={staticFile('remori/book/edge-left.webp')} style={{ position: 'absolute', left: 0, top: 0, height: '100%', width: thickness }} />
    <Img src={staticFile('remori/book/edge-right.webp')} style={{ position: 'absolute', right: 0, top: 0, height: '100%', width: thickness }} />
  </>}
  <Img src={staticFile('remori/book/edge-top.webp')} style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: thickness }} />
  <Img src={staticFile('remori/book/edge-bottom.webp')} style={{ position: 'absolute', left: 0, bottom: 0, width: '100%', height: thickness }} />
</AbsoluteFill>;

export const BookKnot: React.FC<{ width?: number; style?: React.CSSProperties }> = ({ width = 48, style }) =>
  <Img aria-hidden src={staticFile('remori/book/knot.webp')} style={{ width, height: width * 213 / 320, objectFit: 'contain', ...style }} />;

// 装飾は内容より後ろ、下端だけ。文字面では飾りを出さず、本人の言葉を読む場所を空ける。
export const BookSurface: React.FC<{ decoration?: 'page' | 'ending' | 'none'; edges?: boolean }> = ({ decoration = 'page', edges = true }) =>
  <AbsoluteFill data-review-book-paper aria-hidden style={{ background: BOOK.back, overflow: 'hidden', pointerEvents: 'none' }}>
    <Img src={staticFile('remori/book/paper.webp')} style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover' }} />
    {decoration !== 'none' && <Img src={staticFile('remori/book/wave.webp')} style={{ position: 'absolute', width: 1180, height: 1180 * 240 / 890, left: -50, bottom: decoration === 'ending' ? -90 : -200, opacity: decoration === 'ending' ? .8 : .6 }} />}
    {edges && <BookEdges />}
  </AbsoluteFill>;
