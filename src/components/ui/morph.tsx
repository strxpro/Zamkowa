"use client";
import { animate, useReducedMotion } from "motion/react";
import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * "Morph": a picture grows out of the place it occupies in the page into an overlay and shrinks
 * back when the overlay closes (FLIP: one measurement, then only a transform is animated, so it
 * stays smooth on slow phones). Put `target` on the big picture; `from` is the small one that was
 * tapped (it is hidden while its picture is away).
 */
export function useMorph<T extends HTMLElement>(open: boolean, from: HTMLElement | null) {
  const target = useRef<T>(null);
  const reduce = useReducedMotion() ?? false;

  const delta = useCallback(() => {
    const el = target.current;
    if (!el || !from || !from.isConnected) return null;
    const a = from.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    if (!a.width || !b.width) return null;
    return { x: a.left + a.width / 2 - (b.left + b.width / 2), y: a.top + a.height / 2 - (b.top + b.height / 2), scale: a.width / b.width };
  }, [from]);

  useLayoutEffect(() => {
    const el = target.current;
    if (!open || !el) return;
    const d = reduce ? null : delta();
    const run = d ? animate(el, { x: [d.x, 0], y: [d.y, 0], scale: [d.scale, 1] }, { type: "spring", stiffness: 300, damping: 31, mass: 0.9 }) : animate(el, { opacity: [0, 1] }, { duration: 0.2 });
    if (from) from.style.visibility = "hidden";
    return () => {
      run.stop();
      if (from) from.style.visibility = "";
    };
  }, [open, from, delta, reduce]);

  /** send the picture back to where it came from; resolves when it has landed */
  const back = useCallback(async () => {
    const el = target.current;
    const d = reduce ? null : delta();
    if (el && d) await animate(el, { x: d.x, y: d.y, scale: d.scale }, { duration: 0.32, ease: [0.4, 0, 0.2, 1] });
  }, [delta, reduce]);

  return { target, back };
}

/** While an overlay is open: the page behind does not scroll and Escape closes it. */
export function useOverlay(open: boolean, onClose: () => void) {
  useLayoutEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    html.classList.add("lenis-stopped");
    return () => {
      window.removeEventListener("keydown", onKey);
      html.style.overflow = prev;
      html.classList.remove("lenis-stopped");
    };
  }, [open, onClose]);
}
