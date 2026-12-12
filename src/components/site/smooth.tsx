"use client";
import Lenis from "lenis";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useLive } from "@/lib/use-live";

/**
 * Smooth wheel scrolling on desktops (phones keep their native scroll and momentum) and the
 * `[data-reveal]` fade-up used by server-rendered blocks.
 */
export function SmoothScroll() {
  const pathname = usePathname();

  // an old or small phone: mark the page "lite", CSS then stops the decorative loops
  useEffect(() => {
    const nav = navigator as Navigator & { deviceMemory?: number };
    if ((nav.deviceMemory && nav.deviceMemory <= 2) || (nav.hardwareConcurrency && nav.hardwareConcurrency <= 4)) document.documentElement.dataset.lite = "";
  }, []);

  // the intro has played (see Preloader): later pages of this visit open without the wait
  useEffect(() => {
    const id = setTimeout(() => document.documentElement.removeAttribute("data-intro"), 3600);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || matchMedia("(pointer: coarse)").matches) return;
    const lenis = new Lenis({ lerp: 0.1, autoRaf: true, anchors: true, prevent: (node) => Boolean(node.closest("[role='dialog'], [data-lenis-prevent], .leaflet-container")) });
    return () => lenis.destroy();
  }, []);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add("is-in");
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 },
    );
    document.querySelectorAll("[data-reveal]:not(.is-in)").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [pathname]);

  return null;
}

/**
 * Keeps an open page honest: when the owner changes the menu, a table or the hours (panel or
 * Telegram), the content stamp moves and the page quietly re-renders — no reload, no redeploy.
 */
export function LiveRefresh() {
  const router = useRouter();
  const { data } = useLive<{ stamp: number }>("/api/live", 20000);
  const seen = useRef<number | null>(null);
  useEffect(() => {
    if (!data) return;
    if (seen.current !== null && seen.current !== data.stamp) router.refresh();
    seen.current = data.stamp;
  }, [data, router]);
  return null;
}
