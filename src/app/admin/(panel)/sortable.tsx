"use client";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";

export type SortControls = {
  /** spread on the grip element */
  handle: { onPointerDown: (e: ReactPointerEvent) => void; style: CSSProperties };
  up: () => void;
  down: () => void;
  first: boolean;
  last: boolean;
  dragging: boolean;
};

type Drag = { id: string; from: number; to: number; dy: number; settling: boolean };
type Geometry = { startY: number; startScroll: number; tops: number[]; heights: number[]; lastY: number };

/**
 * A vertical list the owner can re-order: drag a row by its grip (pointer events, so finger, pen
 * and mouse behave the same) or tap the up / down buttons. Rows only move with `transform`, the
 * new order is committed once, on release: `onReorder(next)`.
 */
export function SortList<T extends { id: string }>({ items, onReorder, children, gap = 8, className = "" }: { items: T[]; onReorder: (next: T[]) => void; children: (item: T, controls: SortControls) => ReactNode; gap?: number; className?: string }) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const geo = useRef<Geometry | null>(null);
  const rows = useRef(new Map<string, HTMLLIElement>());
  const live = useRef({ items, onReorder, drag });
  useEffect(() => {
    live.current = { items, onReorder, drag };
  });
  const frame = useRef(0);

  const measure = useCallback((clientY: number) => {
    const g = geo.current;
    if (!g) return;
    g.lastY = clientY;
    setDrag((d) => {
      if (!d || d.settling) return d;
      const dy = clientY - g.startY + (window.scrollY - g.startScroll);
      const centre = g.tops[d.from] + g.heights[d.from] / 2 + dy;
      let to = 0;
      g.tops.forEach((top, i) => {
        if (i !== d.from && top + g.heights[i] / 2 < centre) to++;
      });
      return { ...d, dy, to };
    });
  }, []);

  const finish = useCallback(() => {
    cancelAnimationFrame(frame.current);
    document.body.style.userSelect = "";
    const g = geo.current;
    const d = live.current.drag;
    if (!g || !d) return setDrag(null);
    // glide into the exact slot, then commit the new order in one render
    let dy = 0;
    if (d.to > d.from) for (let i = d.from + 1; i <= d.to; i++) dy += g.heights[i] + gap;
    if (d.to < d.from) for (let i = d.to; i < d.from; i++) dy -= g.heights[i] + gap;
    setDrag({ ...d, dy, settling: true });
    setTimeout(() => {
      const { items: list, onReorder: commit } = live.current;
      if (d.to !== d.from) {
        const next = [...list];
        const [moved] = next.splice(d.from, 1);
        next.splice(d.to, 0, moved);
        commit(next);
      }
      geo.current = null;
      setDrag(null);
    }, 170);
  }, [gap]);

  useEffect(() => {
    if (!drag || drag.settling) return;
    const move = (e: PointerEvent) => measure(e.clientY);
    const end = () => finish();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    // near the top / bottom edge the page scrolls by itself while a row is held
    const tick = () => {
      const g = geo.current;
      if (g) {
        const edge = 96;
        const step = g.lastY < edge ? -Math.ceil((edge - g.lastY) / 8) : g.lastY > window.innerHeight - edge ? Math.ceil((g.lastY - (window.innerHeight - edge)) / 8) : 0;
        if (step) {
          window.scrollBy(0, step);
          measure(g.lastY);
        }
      }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      cancelAnimationFrame(frame.current);
    };
    // only the start / end of a drag re-wires the listeners
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.id, drag?.settling, measure, finish]);

  const start = (e: ReactPointerEvent, id: string) => {
    if (drag || (e.pointerType === "mouse" && e.button !== 0)) return;
    const from = items.findIndex((i) => i.id === id);
    const rects = items.map((i) => rows.current.get(i.id)?.getBoundingClientRect());
    if (from < 0 || rects.some((r) => !r)) return;
    e.preventDefault();
    document.body.style.userSelect = "none";
    geo.current = { startY: e.clientY, startScroll: window.scrollY, tops: rects.map((r) => r!.top + window.scrollY), heights: rects.map((r) => r!.height), lastY: e.clientY };
    setDrag({ id, from, to: from, dy: 0, settling: false });
  };

  const nudge = (index: number, by: -1 | 1) => {
    const target = index + by;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    onReorder(next);
  };

  return (
    <ul className={`flex flex-col ${className}`} style={{ gap }}>
      {items.map((item, i) => {
        const dragging = drag?.id === item.id;
        let shift = 0;
        if (drag && !dragging && geo.current) {
          const size = geo.current.heights[drag.from] + gap;
          if (drag.from < drag.to && i > drag.from && i <= drag.to) shift = -size;
          if (drag.to < drag.from && i >= drag.to && i < drag.from) shift = size;
        }
        const style: CSSProperties | undefined = drag
          ? dragging
            ? { transform: `translate3d(0, ${drag.dy}px, 0) scale(${drag.settling ? 1 : 1.02})`, transition: drag.settling ? "transform 160ms var(--ease-soft)" : undefined, zIndex: 5, position: "relative" }
            : { transform: `translate3d(0, ${shift}px, 0)`, transition: "transform 180ms var(--ease-soft)" }
          : undefined;
        return (
          <li
            key={item.id}
            ref={(el) => {
              if (el) rows.current.set(item.id, el);
              else rows.current.delete(item.id);
            }}
            style={style}
            className={dragging ? "rounded-2xl shadow-[0_18px_40px_-18px_rgb(26_19_23/0.55)]" : undefined}
          >
            {children(item, {
              handle: { onPointerDown: (e) => start(e, item.id), style: { touchAction: "none", cursor: dragging ? "grabbing" : "grab" } },
              up: () => nudge(i, -1),
              down: () => nudge(i, 1),
              first: i === 0,
              last: i === items.length - 1,
              dragging,
            })}
          </li>
        );
      })}
    </ul>
  );
}

/** The standard controls of a sortable row: grip to drag + two arrows as the no-drag way. */
export function SortButtons({ controls, label }: { controls: SortControls; label: string }) {
  const arrow = "grid size-11 place-items-center rounded-full bg-fg/6 transition active:scale-90 disabled:opacity-30";
  return (
    <span className="flex shrink-0 items-center gap-1">
      <button type="button" className={arrow} onClick={controls.up} disabled={controls.first} aria-label={`${label}: wyżej`}>
        <Icon name="chevronDown" size={20} className="rotate-180" />
      </button>
      <button type="button" className={arrow} onClick={controls.down} disabled={controls.last} aria-label={`${label}: niżej`}>
        <Icon name="chevronDown" size={20} />
      </button>
    </span>
  );
}

export function SortGrip({ controls, label }: { controls: SortControls; label: string }) {
  return (
    <span {...controls.handle} role="button" tabIndex={-1} aria-label={`${label}: przeciągnij, aby przestawić`} className="grid h-11 w-9 shrink-0 select-none place-items-center rounded-xl text-muted transition-colors hover:bg-fg/6 hover:text-fg">
      <Icon name="grip" size={22} strokeWidth={2.8} />
    </span>
  );
}
