"use client";

import { useState } from "react";

// REMORIの絵。表情が変わるたび（画面が変わるたび）にその表情の小さな動きを1回し、タップすると小さく跳ねて応える
// （社長 10/13「メモリートを、タップしたら、なんか動く」）。
export function Mascot({ mood, alt, className }: { mood: string; alt: string; className?: string }) {
  const [taps, setTaps] = useState(0);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={`${mood}-${taps}`}
      src={`/remori/characters/${mood}.webp`}
      alt={alt}
      className={`r-mascot ${taps ? "tapped" : `m-${mood}`} ${className ?? ""}`}
      onClick={() => setTaps((n) => n + 1)}
      draggable={false}
    />
  );
}
