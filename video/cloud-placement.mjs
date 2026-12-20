// 納品PNGの非透明領域。原画は加工せず、透明余白だけを表示位置の計算から外す。
export const CLOUD_ART = Object.freeze({ size: 1024, x: 76, y: 382, width: 871, height: 260 });
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

// 写真の入り方から余白を選ぶ。主役・字幕・大きい写真という理由で場面ごと消さない。
// 背景へ最大2つ。横長は上下、縦長は側面と下を使い、狭い部分は写真の後ろへ通す。
export function cloudLayout({ frame, top, bottom, index = 0, quiet = false, width = 1080 }) {
  if (![frame?.left, frame?.top, frame?.width, frame?.height, top, bottom, width].every(Number.isFinite)
    || frame.width <= 0 || frame.height <= 0 || width <= 0 || bottom - top < 80) return [];
  const variant = Math.abs(Math.floor(index)) % 6;
  const lower = bottom - frame.top - frame.height, upper = frame.top - top;
  const side = variant % 2 ? 'right' : 'left';
  const firstWidth = [420, 380, 460, 400, 440, 360][variant] * (quiet ? .9 : 1);
  const secondWidth = [330, 390, 350][variant % 3];
  const positions = lower >= 100 ? ['below', upper >= 120 ? 'above' : side]
    : [side, upper >= 120 ? 'above' : side === 'left' ? 'right' : 'left'];
  return positions.slice(0, quiet ? 1 : 2).map((zone, order) => {
    const cloudWidth = order ? secondWidth : firstWidth, height = cloudWidth * CLOUD_ART.height / CLOUD_ART.width;
    const direction = zone === 'left' ? -1 : zone === 'right' ? 1 : (variant + order) % 2 ? -1 : 1;
    // 下の雲は写真の縁の後ろを通す。余白の中央では右下のREMORIの頭飾りに見える。
    const y = zone === 'below' ? frame.top + frame.height - height * .35
      : zone === 'above' ? top + (upper - height) * .55
      : frame.top + frame.height * (order ? .62 : .28) - height / 2;
    // 側面は写真の奥から外へ。上下は余白を横切る。切替ごとに幅・高さ・速さを変える。
    const from = zone === 'left' ? Math.min(frame.left - cloudWidth * .38, 80)
      : zone === 'right' ? Math.max(frame.left + frame.width - cloudWidth * .62, width - cloudWidth - 80)
      : direction > 0 ? -cloudWidth * .22 : width - cloudWidth * .78;
    return { zone, width: cloudWidth, top: clamp(y, top, Math.max(top, bottom - height)), from,
      speed: direction * ([64, 82, 72, 92, 68, 86][variant] - order * 12),
      opacity: quiet ? .52 : order ? .62 : .78, delay: order ? .38 : .12 };
  });
}

// フレーム時刻だけで決まる一方向の流れ。乱数・往復・周期的な浮遊は使わない。
// 長い一枚や長文では、同じ雲を画面外へ流し切って放置せず、6秒ごとに別の軌道へ渡す。
export function cloudPhase(seconds, duration) {
  const elapsed = clamp(seconds, 0, duration), pass = Math.floor(elapsed / 6);
  return { pass, seconds: elapsed - pass * 6, duration: Math.min(6, Math.max(0, duration - pass * 6)) };
}

export function cloudPosition(track, seconds, duration) {
  const elapsed = Math.max(0, seconds - track.delay);
  const fade = clamp(elapsed / .45, 0, 1) * clamp((duration - seconds) / .35, 0, 1);
  return { left: track.from + track.speed * elapsed, top: track.top, width: track.width, opacity: track.opacity * fade };
}
