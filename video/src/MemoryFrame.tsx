import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { Video } from '@remotion/media';
import { Freeze, Img, continueRender, delayRender, useVideoConfig } from 'remotion';
import type { EditShot } from '../edit-plan.mjs';
import { BOOK, BookEdges } from './BookSurface';

// 素材そのものの縦横比に枠を合わせる。余った場所に写真を引き伸ばしたり、ぼかした複製を敷かない。
// 元画像/動画の読み込みを待って寸法を決めるため、AWSのどの分割フレームでも同じ枠になる。
export const MemoryFrame: React.FC<{ shot: EditShot; maxWidth: number; maxHeight: number; still?: boolean; replaySeconds?: number; onSize?: (size: { width: number; height: number }) => void }> = ({ shot, maxWidth, maxHeight, still = false, replaySeconds, onSize }) => {
  const { fps } = useVideoConfig();
  const [ratio, setRatio] = useState<number | null>(null);
  const [handle] = useState(() => delayRender('素材の縦横比を確かめる'));
  useEffect(() => { if (ratio || !shot.src) continueRender(handle); }, [ratio, shot.src, handle]);
  useEffect(() => () => continueRender(handle), [handle]);
  const receiveVideo = useCallback((frame: CanvasImageSource) => {
    const source = frame as { displayWidth?: number; displayHeight?: number; videoWidth?: number; videoHeight?: number; width?: number; height?: number };
    const width = source.displayWidth ?? source.videoWidth ?? source.width;
    const height = source.displayHeight ?? source.videoHeight ?? source.height;
    if (width && height) setRatio(width / height);
  }, []);
  const aspect = ratio ?? 1;
  const width = Math.min(maxWidth - 20, (maxHeight - 20) * aspect), height = width / aspect;
  // 写真を収めた実寸を背景にも渡す。描画待ちを解除する前に確定し、AWSの分割描画でも揃える。
  useLayoutEffect(() => { if (ratio && shot.src) onSize?.({ width: width + 20, height: height + 20 }); }, [ratio, shot.src, width, height, onSize]);
  if (!shot.src) return null;
  const style: React.CSSProperties = { width: '100%', height: '100%' };
  // 結びのアルバムだけ、選んだ動画区間を無音で見返す。区間の終わりを越えて再生しない。
  const replayAt = replaySeconds !== undefined && shot.kind === 'video' ? Math.min(Math.max(shot.from, shot.to - 1 / fps), shot.from + Math.max(0, replaySeconds)) : undefined;
  const video = <Video src={shot.src} muted objectFit="contain" onVideoFrame={receiveVideo} style={style} />;
  return <div data-review-source="complete" style={{ position: 'relative', flexShrink: 0, width: width + 20, height: height + 20, padding: 10, background: BOOK.back, boxShadow: '0 12px 34px #44332624', borderRadius: 3 }}>
    <BookEdges />
    {shot.kind === 'photo' ? <Img src={shot.src} onLoad={event => setRatio(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight)} style={{ ...style, objectFit: 'contain' }} />
      : still || shot.kind === 'freeze' || replayAt !== undefined ? <Freeze frame={Math.round((replayAt ?? (still ? shot.sharpAt ?? shot.freezeAt ?? shot.from : shot.freezeAt ?? shot.from)) * fps)}>{video}</Freeze>
      : <Video src={shot.src} trimBefore={Math.round(shot.from * fps)} muted objectFit="contain" onVideoFrame={receiveVideo} style={style} />}
  </div>;
};
