"use client";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/**
 * A rendered image sequence on a canvas. The frames start loading shortly before `target` comes
 * into view (a coarse pass first, so scrubbing works at once). `still` (reduced motion) or a
 * data-saver connection loads a single frame instead; `lite` tells the caller that happened.
 * Returns `draw(i)`: paint frame i, or the nearest one that has arrived.
 */
export function useFrames(target: RefObject<HTMLElement | null>, canvas: RefObject<HTMLCanvasElement | null>, opts: { count: number; src: (i: number) => string; size: number; still: boolean; rest: number }) {
  const { count, src, size, still, rest } = opts;
  const frames = useRef<(HTMLImageElement | undefined)[]>([]);
  const want = useRef(rest);
  const [lite, setLite] = useState(false);

  const draw = useCallback(
    (i: number) => {
      want.current = i;
      const ctx = canvas.current?.getContext("2d");
      if (!ctx) return;
      let img: HTMLImageElement | undefined;
      for (let k = 0; k < count && !img; k++) img = frames.current[i - k] ?? frames.current[i + k];
      if (!img) return;
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(img, 0, 0, size, size);
    },
    [canvas, count, size],
  );

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    if (saver) setLite(true);
    const load = (i: number) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        frames.current[i] = img;
        if (Math.abs(want.current - i) < 4) draw(want.current);
      };
      img.src = src(i);
    };
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        if (still || saver) {
          want.current = rest;
          load(rest);
          return;
        }
        for (let i = 0; i < count; i += 4) load(i);
        for (let i = 0; i < count; i++) if (i % 4) load(i);
      },
      { rootMargin: "120% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
    // `src` is a module-level function at every call site
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, draw, still, count, rest]);

  return { draw, lite };
}
