"use client";
import { AnimatePresence, animate, MotionConfig, motion, useMotionValue, useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/components/i18n";
import { calmDown, forgive, offend, pick, say, tease, temper, TEASE_LIMIT } from "./brain";
import { MascotContext, type MascotApi } from "./context";
import { FooterPet } from "./footer-pet";
import { PetBody, type Face } from "./pet-body";
import "./mascot.css";

/**
 * Baszta, the restaurant's little brick tower, and the one thing it does for the forms: when the
 * guest leaves a field empty or wrong, it pops up beside that field (never on it), says so with a
 * joke built from the field's label, and leaves by itself after a few seconds, earlier once the
 * guest starts typing. It can be dragged about and tapped; tease it often enough in a short while and
 * it takes offence, turns its back and walks off, and the next time it sulks (brain.ts).
 * It never takes the focus and never blocks a tap on the page: only the tower itself catches the
 * pointer. Screen readers hear its line through a polite live region.
 * Also mounts the pet at the end of every page (footer-pet.tsx).
 */

type Show = {
  key: number;
  /** one more for every forgot(): the field it points at may have changed */
  n: number;
  line: string;
  face: Face;
  /** the bubble's side of the tower, and how wide it may grow there */
  side: "left" | "right";
  room: number;
  sulky: boolean;
};

const spring = { type: "spring", stiffness: 340, damping: 26 } as const;

/** the tower's width on screen; its height is 1.4 × that */
const petWidth = () => (window.innerWidth >= 768 ? 92 : 78);

/** where the tower stands for a field: beside it on a wide screen, above or below it at the edge on a phone */
function place(el: HTMLElement | null | undefined, sulky: boolean) {
  const W = petWidth();
  const H = W * 1.4;
  const vv = window.visualViewport;
  const vw = document.documentElement.clientWidth;
  const top = vv ? vv.offsetTop : 0;
  const vh = vv ? vv.height : window.innerHeight;
  const minY = top + (top > 0 ? 10 : 76); // below the header unless the keyboard has pushed the page up
  const maxY = top + vh - H - 14;
  const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
  const r = el?.isConnected ? el.getBoundingClientRect() : null;
  const BUBBLE = 240;

  if (!r) {
    // no field to point at: the middle of the right edge; sulking, it only peeks out
    const x = sulky ? vw - W * 0.66 : vw - W - 12;
    return { x, y: clampY(top + vh * 0.42 - H / 2), side: "left" as const, room: Math.min(BUBBLE, x - 14), look: "left" as const, pose: sulky ? ("cross" as const) : ("wave" as const), W };
  }
  const midY = clampY(r.top + r.height / 2 - H * 0.6);
  // beside the whole form, not just the field, so it never stands on the field next to it
  const box = (el?.closest("form, .card, [data-pet-beside]") ?? el)?.getBoundingClientRect() ?? r;
  if (!sulky && vw - box.right >= W + 30 + 190) {
    const x = box.right + 18;
    return { x, y: midY, side: "right" as const, room: Math.min(BUBBLE, vw - x - W - 20), look: "left" as const, pose: "point-l" as const, W };
  }
  if (!sulky && box.left >= W + 30 + 190) {
    const x = box.left - 18 - W;
    return { x, y: midY, side: "left" as const, room: Math.min(BUBBLE, x - 14), look: "right" as const, pose: "point-r" as const, W };
  }
  // a phone (or a sulk): at the right edge, just above the field, or just below it when there is no
  // room above; sulking, it keeps its distance and only peeks out from behind the edge
  const x = sulky ? vw - W * 0.66 : vw - W - 10;
  const above = r.top - 8 - H >= minY;
  const below = r.bottom + 8 + H <= top + vh - 10;
  // a field taller than the free screen: the roomier end of it
  const y = above ? r.top - 8 - H : below ? r.bottom + 8 : r.top - top > top + vh - r.bottom ? minY : maxY;
  return { x, y, side: "left" as const, room: Math.min(BUBBLE, x - 14), look: "left" as const, pose: sulky ? ("cross" as const) : ("point-l" as const), W };
}

/** an empty or wrong field: no value, or marked invalid by the form */
function missing(el: HTMLElement | null | undefined) {
  if (!el?.isConnected) return false;
  const field = el.matches("input, textarea, select") ? (el as HTMLInputElement) : el.querySelector<HTMLInputElement>("input, textarea, select");
  if (el.getAttribute("aria-invalid") === "true" || field?.getAttribute("aria-invalid") === "true") return true;
  return field ? !field.value.trim() : false;
}

export function MascotProvider({ children }: { children: ReactNode }) {
  const { d } = useI18n();
  const m = d.mascot;
  const words = useRef(m);
  words.current = m;
  const reduce = useReducedMotion();
  const still = useRef(reduce);
  still.current = reduce;
  const pathname = usePathname();

  const [show, setShow] = useState<Show | null>(null);
  const [spoken, setSpoken] = useState("");
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const width = useRef(78);
  const field = useRef<HTMLElement | null>(null);
  const timers = useRef<number[]>([]);
  const count = useRef(0);
  const gone = useRef(true);
  // offended and on its way out: taps and drags no longer count
  const leaving = useRef(false);

  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  const later = (ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  const set = (patch: Partial<Omit<Show, "face">> & { face?: Partial<Face> }) =>
    setShow((s) => (s ? { ...s, ...patch, face: { ...s.face, ...(patch.face ?? {}) } } : s));
  const moveTo = (x: number, y: number) => {
    if (still.current) {
      px.set(x);
      py.set(y);
    } else {
      void animate(px, x, spring);
      void animate(py, y, spring);
    }
  };

  /** walks off the nearer side of the screen (or fades, with reduced motion), then is gone */
  const walkOff = useCallback(
    (back: boolean) => {
      clear();
      leaving.current = true;
      if (still.current) {
        gone.current = true;
        setShow(null);
        return;
      }
      const vw = document.documentElement.clientWidth;
      const right = px.get() + width.current / 2 > vw / 2;
      set({ face: { walk: true, facing: back ? "back" : "front", look: right ? "right" : "left", pose: "rest" }, line: "" });
      const to = right ? vw + 30 : -width.current - 30;
      const ms = Math.min(2400, Math.max(900, Math.abs(to - px.get()) * 9));
      void animate(px, to, { duration: ms / 1000, ease: "linear" });
      later(ms, () => {
        gone.current = true;
        setShow(null);
      });
    },
    [],
  );

  /** a happy word and off it goes */
  const bye = useCallback(() => {
    clear();
    const sulky = temper() === "sulky";
    if (sulky) return walkOff(true);
    set({ line: pick(words.current.bye, "bye"), face: { mood: "happy", pose: "wave" } });
    later(1300, () => walkOff(false));
  }, [walkOff]);

  const takeOffence = () => {
    clear();
    leaving.current = true;
    offend();
    calmDown();
    const line = pick(words.current.offended, "offended");
    set({ line, face: { mood: "offended", pose: "cross", look: "ahead" } });
    setSpoken(line);
    later(1500, () => walkOff(true));
  };

  /** the guest left `el` empty: appear beside it */
  const forgot = useCallback(
    (what: string, el?: HTMLElement | null) => {
      clear();
      field.current = el ?? null;
      const mood = temper();
      const w = words.current;
      const question = /[?]\s*$/.test(what);
      const line = mood === "sulky" ? say(pick(w.sulky, "sulky"), what) : mood === "makeUp" ? say(w.makeUp, what) : question ? say(pick(w.ask, "ask"), what) : say(pick(w.forgot, "forgot"), what);
      if (mood === "makeUp") forgive();
      const sulky = mood === "sulky";
      setSpoken("");
      // a moment for the form's own focus to scroll the field into view
      later(110, () => {
        const p = place(field.current, sulky);
        width.current = p.W;
        const fresh = gone.current;
        gone.current = false;
        leaving.current = false;
        if (fresh) {
          px.set(p.x);
          py.set(p.y);
        } else moveTo(p.x, p.y);
        const n = ++count.current;
        setShow((s) => ({
          key: fresh || !s ? n : s.key,
          n,
          line,
          side: p.side,
          room: p.room,
          sulky,
          face: { mood: sulky ? "offended" : mood === "makeUp" ? "happy" : "talk", pose: p.pose, look: p.look, facing: "front", walk: false },
        }));
        setSpoken(line);
        later(1700, () => set({ face: { mood: sulky ? "offended" : "idle" } }));
        if (sulky) {
          later(3600, () => walkOff(true));
          return;
        }
        // left alone, it reminds once with a hop, then says goodbye
        later(4300, () => {
          if (!missing(field.current)) return bye();
          set({ face: { mood: "talk", pose: p.pose } });
          if (!still.current) void animate(py, [py.get(), py.get() - 16, py.get()], { duration: 0.42, ease: "easeOut" });
          later(900, () => set({ face: { mood: "idle" } }));
        });
        later(7600, bye);
      });
    },
    [bye, walkOff],
  );

  // typing into the field it pointed at: it cheers and leaves
  useEffect(() => {
    if (!show || show.sulky) return;
    const el = field.current;
    if (!el) return;
    let done = false;
    const typed = () => {
      if (done) return;
      done = true;
      clear();
      later(350, bye);
    };
    el.addEventListener("input", typed);
    el.addEventListener("change", typed);
    return () => {
      el.removeEventListener("input", typed);
      el.removeEventListener("change", typed);
    };
  }, [show?.n, show?.sulky, bye]);

  // the page scrolls or the keyboard opens: keep beside the field
  useEffect(() => {
    if (!show) return;
    let raf = 0;
    const follow = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (gone.current || leaving.current || !field.current?.isConnected) return;
        const p = place(field.current, show.sulky);
        px.set(p.x);
        py.set(p.y);
      });
    };
    window.addEventListener("scroll", follow, { passive: true });
    window.addEventListener("resize", follow);
    window.visualViewport?.addEventListener("resize", follow);
    window.visualViewport?.addEventListener("scroll", follow);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", follow);
      window.removeEventListener("resize", follow);
      window.visualViewport?.removeEventListener("resize", follow);
      window.visualViewport?.removeEventListener("scroll", follow);
    };
  }, [show?.n, show?.sulky, show !== null]);

  // another page: it goes with the old one
  useEffect(() => {
    clear();
    gone.current = true;
    setShow(null);
  }, [pathname]);
  useEffect(() => clear, []);

  const onHit = () => {
    if (!show || leaving.current) return;
    clear();
    if (show.sulky || temper() === "sulky") {
      offend();
      set({ line: words.current.noTouch, face: { mood: "offended", pose: "cross" } });
      later(1100, () => walkOff(true));
      return;
    }
    if (tease() >= TEASE_LIMIT) return takeOffence();
    set({ line: pick(words.current.hit, "hit"), face: { mood: "hurt", pose: "up" } });
    later(1300, () => set({ face: { mood: "idle", pose: show.face.pose === "up" ? "rest" : show.face.pose } }));
    later(4200, bye);
  };
  const onGrab = () => {
    if (leaving.current) return;
    clear();
    set({ line: pick(words.current.drag, "drag"), face: { mood: "happy", pose: "up" } });
  };
  const onDrop = () => {
    if (leaving.current) return;
    if (tease() >= TEASE_LIMIT) return takeOffence();
    set({ face: { mood: "dizzy", pose: "rest" } });
    later(1500, () => set({ face: { mood: "idle" } }));
    later(4200, bye);
  };

  const api = useMemo<MascotApi>(() => ({ forgot }), [forgot]);

  return (
    <MascotContext.Provider value={api}>
      {children}
      <MotionConfig reducedMotion="user">
        <div className="pet-layer">
          <AnimatePresence>
            {show && (
              <motion.div key={show.key} className="pet" style={{ x: px, y: py, width: width.current }} exit={{ opacity: 0, transition: { duration: 0.2 } }}>
                <motion.div initial={{ opacity: 0, scale: 0.4, y: 36 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ type: "spring", stiffness: 420, damping: 17 }} style={{ transformOrigin: "50% 100%" }}>
                  <AnimatePresence mode="popLayout" initial={false}>
                    {show.line && (
                      <motion.p key={show.line} aria-hidden className="pet-bubble" data-side={show.side} style={{ maxWidth: Math.max(140, show.room) }} initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.12 } }} transition={{ type: "spring", stiffness: 520, damping: 28 }}>
                        {show.line}
                      </motion.p>
                    )}
                  </AnimatePresence>
                  <PetBody
                    face={show.face}
                    limits={(self) => {
                      const vw = document.documentElement.clientWidth;
                      const vh = window.innerHeight;
                      return { left: 6 - self.left, right: vw - 6 - self.right, top: 6 - self.top, bottom: vh - 6 - self.bottom };
                    }}
                    onHit={onHit}
                    onGrab={onGrab}
                    onDrop={onDrop}
                  />
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
          <p className="sr-only" aria-live="polite">
            {spoken}
          </p>
        </div>
        <FooterPet />
      </MotionConfig>
    </MascotContext.Provider>
  );
}
