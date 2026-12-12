"use client";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const PX_PER_MM = 96 / 25.4;

/**
 * Shows something drawn in millimetres (a card, an A4 sheet) scaled to the width of its column.
 * Printing ignores the scale (see CARD_CSS), so paper always gets the real size.
 */
export function Fit({ width, height, max = 1, className = "", children }: { width: number; height: number; max?: number; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setK(Math.min(max, el.clientWidth / (width * PX_PER_MM)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width, max]);
  return (
    <div ref={box} className={className} style={{ height: k ? `${height * k}mm` : undefined, aspectRatio: k ? undefined : `${width} / ${height}`, opacity: k ? 1 : 0 }}>
      <div style={{ width: `${width}mm`, height: `${height}mm`, transform: `scale(${k || 1})`, transformOrigin: "top left" }}>{children}</div>
    </div>
  );
}
