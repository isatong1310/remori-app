const clamp = n => Math.min(1, Math.max(0, n));
const ease = n => { const t = clamp(n); return t * t * (3 - 2 * t); };
function key(t, stops) {
  const end = stops.findIndex(([at]) => at >= t);
  if (end <= 0) return stops[end < 0 ? stops.length - 1 : 0][1];
  const [a, x] = stops[end - 1], [b, y] = stops[end];
  return x + (y - x) * ease((t - a) / (b - a));
}

// REMORIは画面を横断せず、素材の脇に立ってから役目を果たす。
// 写真の主役や言葉を隠す大きさ・跳ね続ける動きを使わない。
export function remoriPerformance({ action, frame, fps = 30, duration, words = false, pace = 'natural' }) {
  const t = clamp(frame / Math.max(1, duration * fps - 1));
  const tempo = { natural: 1, brisk: 1.18, gentle: .85 }[pace] ?? 1;
  const beat = clamp(frame / fps * tempo);
  const width = 204, floor = words ? 1360 : 1810;
  const arrival = ease(frame / Math.max(1, fps * .4));
  let angle = 0, pose = 'normal';
  if (action === 'listen') {
    angle = key(beat, [[0, 0], [.35, 5], [.7, 0], [1, 0]]);
    pose = beat < .35 ? 'normal' : beat < .7 ? 'nod' : 'cherish';
  } else if (action === 'tie') {
    angle = key(t, [[0, 0], [.4, -5], [.65, 0], [1, 0]]);
    pose = t < .3 ? 'cherish' : t < .65 ? 'remember' : 'book';
  } else if (action === 'peek') {
    angle = key(beat, [[0, -5], [.5, 4], [1, 0]]);
    pose = beat < .55 ? 'think' : 'remember';
  } else {
    // 読めなかった物を演じず、その素材へ目を向けて示し、最後は受け止める。
    pose = t < .18 ? 'normal' : t < .52 ? 'offer' : t < .78 ? 'remember' : 'cherish';
  }
  return { x: 818 + (1 - arrival) * 26, y: floor - width, width, height: width, angle, scale: 1,
    pose, progress: t, thread: action === 'tie' };
}
