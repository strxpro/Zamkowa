"use client";
import { useSyncExternalStore } from "react";

/**
 * Has the guest scrolled down to the end of the page? True while the site's footer
 * (footer[data-site-footer]) reaches into the lower part of the screen and the page has been
 * scrolled past its first screen. The dock turns into the round "back to top" button then
 * (components/site/dock.tsx). One observer for the whole page, whoever asks.
 */
let atEnd = false;
const subs = new Set<() => void>();
let stop: (() => void) | null = null;

function start() {
  const foot = document.querySelector("footer[data-site-footer]");
  if (!foot) return () => {};
  let seen = false;
  const check = () => {
    const next = seen && window.scrollY > window.innerHeight * 0.5;
    if (next === atEnd) return;
    atEnd = next;
    subs.forEach((f) => f());
  };
  const io = new IntersectionObserver(
    ([e]) => {
      seen = e.isIntersecting;
      check();
    },
    { rootMargin: "0px 0px -18% 0px" },
  );
  io.observe(foot);
  window.addEventListener("scroll", check, { passive: true });
  return () => {
    io.disconnect();
    window.removeEventListener("scroll", check);
  };
}

function subscribe(fn: () => void) {
  subs.add(fn);
  stop ??= start();
  return () => {
    subs.delete(fn);
    if (subs.size || !stop) return;
    stop();
    stop = null;
    atEnd = false;
  };
}

export const useAtEnd = () =>
  useSyncExternalStore(
    subscribe,
    () => atEnd,
    () => false,
  );

/**
 * Back to the top of the page: a smooth glide (Lenis, when it runs, follows the window), cut short
 * the moment the guest scrolls themselves; a jump with reduced motion. The focus goes to the top too.
 */
export function toTop(reduce: boolean) {
  const from = window.scrollY;
  const land = () => {
    const main = document.querySelector<HTMLElement>("main");
    if (main) {
      if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
      main.focus({ preventScroll: true });
    }
  };
  if (reduce || from < 2) {
    window.scrollTo({ top: 0, behavior: "instant" });
    land();
    return;
  }
  const ms = Math.min(1300, 420 + from * 0.18);
  const t0 = performance.now();
  let raf = 0;
  const quit = () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("wheel", quit);
    window.removeEventListener("touchstart", quit);
    window.removeEventListener("keydown", quit);
  };
  window.addEventListener("wheel", quit, { passive: true });
  window.addEventListener("touchstart", quit, { passive: true });
  window.addEventListener("keydown", quit);
  // ease in and out (quartic): it lifts off gently and lands without a bump
  const ease = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);
  const step = (now: number) => {
    const t = Math.min(1, (now - t0) / ms);
    window.scrollTo({ top: Math.round(from * (1 - ease(t))), behavior: "instant" });
    if (t < 1) raf = requestAnimationFrame(step);
    else {
      quit();
      land();
    }
  };
  raf = requestAnimationFrame(step);
}
