"use client";
import { Accent, plain } from "@/components/ui/accent";
import { animate, motion, motionValue, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform, type AnimationPlaybackControlsWithThen, type MotionValue } from "motion/react";
import Image from "next/image";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject, type WheelEvent } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";
import { useOverlay } from "@/components/ui/morph";
import "./gallery.css";

export type Shot = { src: string; /** "3/2", "3/4" … */ ratio: string };

const num = (ratio: string) => {
  const [w, h] = ratio.split("/").map(Number);
  return w / h;
};
/** how crooked each picture hangs, in degrees (repeats) */
const TILT = [-1.4, 1.1, 0.8, -0.9, 1.5, -1.1];
const mod = (k: number, n: number) => ((k % n) + n) % n;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

type Open = { i: number; from: HTMLElement | null };

/** one framed photograph on its nail; a tap makes it grow out of the frame */
function Hang({ shot, i, n, label, sizes, onOpen, className = "" }: { shot: Shot; i: number; n: number; label: string; sizes: string; onOpen: (o: Open) => void; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "0px 0px -6% 0px" }} transition={{ type: "spring", stiffness: 110, damping: 18, delay: (i % 2) * 0.07 }}>
      <button type="button" data-shot={i} onClick={(e) => onOpen({ i, from: e.currentTarget.querySelector<HTMLElement>(".frame-pic") })} aria-label={`${label} ${i + 1}/${n}`} className="frame block w-full transition-transform duration-500 ease-[var(--ease-expo)] active:scale-[0.97] md:hover:!rotate-0" style={{ rotate: `${TILT[i % TILT.length]}deg` }}>
        <span className="frame-pic block" style={{ aspectRatio: shot.ratio }}>
          <Image src={shot.src} alt="" fill sizes={sizes} className="object-cover" />
        </span>
      </button>
    </motion.div>
  );
}

/**
 * The pictures on the wall, hung salon-style (nothing scrolls sideways). The first photograph is
 * the big one under the picture light, two smaller ones keep it company, the rest follow in
 * columns. Tap one and it grows out of its frame into an endless cover flow (`Viewer`).
 */
export function Gallery({ shots }: { shots: Shot[] }) {
  const { d } = useI18n();
  const [open, setOpen] = useState<Open | null>(null);
  const wall = useRef<HTMLElement>(null);
  const label = plain(d.home.gallery.title);
  const n = shots.length;
  const [lead, ...others] = shots;
  const side = others.slice(0, 2);
  const rest = others.slice(2);
  const closed = useCallback(() => setOpen(null), []);

  return (
    <section ref={wall} data-theme="ink" className="section brick overflow-hidden">
      <div className="wrap [--frame:var(--c-oak)]">
        <h2 className="display t-1" data-reveal>
          <Accent>{d.home.gallery.title}</Accent>
        </h2>

        {lead && (
          <div className="mt-10 grid gap-x-6 md:mt-14 md:gap-x-10 lg:grid-cols-[1.5fr_1fr] lg:gap-x-16">
            <div className="picture-light relative pt-8 md:pt-12">
              <Hang shot={lead} i={0} n={n} label={label} sizes="(max-width: 1023px) 92vw, 700px" onOpen={setOpen} />
            </div>
            {side.length > 0 && (
              <div className="grid grid-cols-2 items-start gap-x-6 pt-9 md:gap-x-10 md:pt-12 lg:grid-cols-[1fr_0.82fr] lg:pt-24">
                {side.map((s, k) => (
                  <Hang key={s.src} shot={s} i={k + 1} n={n} label={label} sizes="(max-width: 1023px) 44vw, 260px" onOpen={setOpen} className={`pt-8 md:pt-12 ${k === 1 ? "lg:mt-28" : ""}`} />
                ))}
              </div>
            )}
          </div>
        )}

        <ul className="mt-9 columns-2 gap-x-6 md:mt-12 md:columns-3 md:gap-x-10 lg:mt-6 lg:columns-4">
          {rest.map((s, k) => (
            <li key={s.src} className="mb-9 break-inside-avoid pt-8 md:mb-12 md:pt-12">
              <Hang shot={s} i={k + 1 + side.length} n={n} label={label} sizes="(max-width: 767px) 44vw, (max-width: 1023px) 30vw, 280px" onOpen={setOpen} />
            </li>
          ))}
        </ul>
        <p className="mt-2 text-muted">{d.home.gallery.note}</p>
      </div>
      {open && n > 0 && createPortal(<Viewer shots={shots} start={open.i} from={open.from} wall={wall} onClosed={closed} />, document.body)}
    </section>
  );
}

/** the frame's own tilt as it hangs now (0 while a mouse holds it straight) */
const tiltOf = (pic: HTMLElement) => parseFloat(getComputedStyle(pic.closest<HTMLElement>(".frame") ?? pic).rotate) || 0;

/** a photo on the wall, found by its place in the list */
const picOf = (wall: HTMLElement | null, i: number) => wall?.querySelector<HTMLElement>(`[data-shot="${i}"] .frame-pic`) ?? null;

/** The elastic pull of a vertical drag: 1:1 at first, then ever stiffer, never more than `max`. */
const rubber = (d: number, max: number) => Math.sign(d) * max * (1 - Math.exp(-Math.abs(d) / max));

type Flight = { x: MotionValue<number>; y: MotionValue<number>; scale: MotionValue<number>; rotate: MotionValue<number>; opacity: MotionValue<number> };
const flight = (): Flight => ({ x: motionValue(0), y: motionValue(0), scale: motionValue(1), rotate: motionValue(0), opacity: motionValue(1) });
type Grab = { id: number; x0: number; y0: number; p0: number; axis: "x" | "y" | null; k: number | null; trail: { t: number; x: number; y: number }[] };
type Run = AnimationPlaybackControlsWithThen;

/**
 * The endless cover flow. `pos` is a float index that never wraps: slot k shows photo k mod n, so
 * the loop has no seam to jump over. Every slot's place, size, turn and blur are pure functions
 * of its distance from `pos` (transform and opacity only). Blur is never animated: under the sharp
 * photo lies a tiny, statically blurred copy, and the sharp one fades out as the photo moves to the
 * side. The middle photo carries the flight (out of its frame, back into it) and the vertical pull.
 */
function Viewer({ shots, start, from, wall, onClosed }: { shots: Shot[]; start: number; from: HTMLElement | null; wall: RefObject<HTMLElement | null>; onClosed: () => void }) {
  const { d } = useI18n();
  const reduce = useReducedMotion() ?? false;
  const n = shots.length;
  const pos = useMotionValue(start);
  const step = useMotionValue(300);
  const reveal = useMotionValue(0);
  const pull = useMotionValue(0);
  const [fly] = useState(flight);
  const [still] = useState(flight);
  const backdrop = useTransform([reveal, pull], ([r, p]: number[]) => r * (1 - 0.5 * p));
  const chrome = useTransform([reveal, pull], ([r, p]: number[]) => r * (1 - p));

  const [at, setAt] = useState(start);
  const atRef = useRef(start);
  useMotionValueEvent(pos, "change", (v) => {
    const r = Math.round(v);
    if (r !== atRef.current) {
      atRef.current = r;
      setAt(r);
    }
  });

  const slots = useRef(new Map<number, HTMLDivElement>());
  const closeBtn = useRef<HTMLButtonElement>(null);
  const run = useRef<Run | null>(null);
  const flights = useRef<Run[]>([]);
  const aim = useRef(start);
  const grab = useRef<Grab | null>(null);
  const closing = useRef(false);
  const wheel = useRef(0);
  const done = useRef(onClosed);
  done.current = onClosed;

  const stopFlight = useCallback(() => {
    for (const f of flights.current) f.stop();
    flights.current = [];
  }, []);

  // how far apart the photos stand, and how far a vertical pull may stretch
  const stretch = useRef(380);
  useLayoutEffect(() => {
    const measure = () => {
      const w = window.innerWidth;
      step.set(w < 768 ? w * 0.5 : Math.min(w * 0.36, 560));
      stretch.current = window.innerHeight * 0.45;
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [step]);

  // open: the photo grows out of its frame, everything else fades in around it
  useLayoutEffect(() => {
    const slot = slots.current.get(start);
    const a = from?.isConnected ? from.getBoundingClientRect() : null;
    if (slot && from && a && a.width > 0 && a.bottom > 0 && a.top < window.innerHeight && !reduce) {
      const b = slot.getBoundingClientRect();
      fly.x.set(a.left + a.width / 2 - (b.left + b.width / 2));
      fly.y.set(a.top + a.height / 2 - (b.top + b.height / 2));
      fly.scale.set(from.offsetWidth / slot.offsetWidth);
      fly.rotate.set(tiltOf(from));
      const spring = { type: "spring", stiffness: 300, damping: 31, mass: 0.9 } as const;
      flights.current = [animate(fly.x, 0, spring), animate(fly.y, 0, spring), animate(fly.scale, 1, spring), animate(fly.rotate, 0, spring)];
    } else {
      fly.opacity.set(0);
      flights.current = [animate(fly.opacity, 1, { duration: 0.22 })];
    }
    const fade = animate(reveal, 1, { duration: reduce ? 0.2 : 0.38, delay: reduce ? 0 : 0.06, ease: [0.22, 1, 0.36, 1] });
    closeBtn.current?.focus({ preventScroll: true });
    const runs = run;
    return () => {
      fade.stop();
      stopFlight();
      runs.current?.stop();
      from?.closest<HTMLElement>("button")?.focus({ preventScroll: true });
    };
  }, [start, from, reduce, fly, reveal, stopFlight]);

  // the photo in the middle is away from the wall: its frame waits empty
  const cur = mod(at, n);
  useEffect(() => {
    const pic = picOf(wall.current, cur);
    if (!pic) return;
    pic.style.visibility = "hidden";
    return () => {
      pic.style.visibility = "";
    };
  }, [cur, wall]);

  const goTo = useCallback(
    (t: number, velocity = 0) => {
      aim.current = t;
      run.current?.stop();
      if (reduce) {
        // no travel: the next photo is simply there, the middle one fades in
        pos.set(t);
        fly.opacity.set(0);
        run.current = animate(fly.opacity, 1, { duration: 0.22 });
        return;
      }
      run.current = animate(pos, t, { type: "spring", stiffness: 260, damping: 30, velocity, restDelta: 0.0005 });
    },
    [reduce, pos, fly],
  );
  const by = useCallback((dir: 1 | -1) => goTo((run.current?.state === "running" ? aim.current : Math.round(pos.get())) + dir), [goTo, pos]);

  /** back into its frame when that is on the screen, otherwise away the way it was thrown */
  const close = useCallback(
    async (vy = 0) => {
      if (closing.current) return;
      closing.current = true;
      run.current?.stop();
      stopFlight();
      const k = Math.round(pos.get());
      if (pos.get() !== k) pos.set(k);
      const slot = slots.current.get(k);
      const pic = picOf(wall.current, mod(k, n));
      const a = pic?.getBoundingClientRect();
      const out = animate(reveal, 0, { duration: reduce ? 0.18 : 0.3, ease: [0.4, 0, 0.2, 1] });
      const slack = animate(pull, 0, { duration: 0.3 });
      if (slot && pic && a && a.width > 0 && a.bottom > 0 && a.top < window.innerHeight && !reduce) {
        const b = slot.getBoundingClientRect();
        const spring = { type: "spring", stiffness: 320, damping: 34 } as const;
        flights.current = [
          animate(fly.x, a.left + a.width / 2 - (b.left + b.width / 2), { ...spring, restDelta: 0.5 }),
          animate(fly.y, a.top + a.height / 2 - (b.top + b.height / 2), { ...spring, velocity: vy, restDelta: 0.5 }),
          animate(fly.scale, pic.offsetWidth / slot.offsetWidth, { ...spring, restDelta: 0.001 }),
          animate(fly.rotate, tiltOf(pic), spring),
        ];
      } else if (reduce) {
        flights.current = [animate(fly.opacity, 0, { duration: 0.18 })];
      } else {
        const dir = Math.sign(vy || fly.y.get());
        flights.current = [animate(fly.opacity, 0, { duration: 0.24 }), animate(fly.scale, 0.92, { duration: 0.24 }), animate(fly.y, fly.y.get() + dir * window.innerHeight * 0.35, { duration: 0.24, ease: [0.4, 0, 1, 1] })];
      }
      await Promise.all([out, slack, ...flights.current]);
      done.current();
    },
    [n, pos, reduce, wall, fly, pull, reveal, stopFlight],
  );
  const onEsc = useCallback(() => void close(), [close]);
  useOverlay(true, onEsc);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") by(1);
      else if (e.key === "ArrowLeft") by(-1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [by]);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (closing.current || e.button !== 0 || grab.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const hit = (e.target as HTMLElement).closest<HTMLElement>("[data-k]");
    // a finger on a moving photo catches it where it is
    run.current?.stop();
    grab.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, p0: pos.get(), axis: null, k: hit ? Number(hit.dataset.k) : null, trail: [{ t: e.timeStamp, x: e.clientX, y: e.clientY }] };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    if (!g.axis) {
      if (Math.hypot(dx, dy) < 7) return;
      g.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
      stopFlight();
      if (g.axis === "x") {
        // still on its way out of the frame: it is simply there now
        fly.x.set(0);
        fly.y.set(0);
        fly.scale.set(1);
        fly.rotate.set(0);
        fly.opacity.set(1);
      }
    }
    g.trail.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
    if (g.trail.length > 8) g.trail.shift();
    if (g.axis === "x") pos.set(g.p0 - dx / step.get());
    else {
      fly.y.set(rubber(dy, stretch.current));
      fly.scale.set(1 - Math.min(Math.abs(dy) / 1600, 0.12));
      pull.set(clamp01(Math.abs(dy) / 260));
    }
  };
  const up = (e: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    grab.current = null;
    // speed over the last ~100 ms of the gesture
    const last = g.trail[g.trail.length - 1];
    const first = g.trail.find((p) => last.t - p.t <= 100) ?? last;
    const dt = Math.max(last.t - first.t, 1) / 1000;
    const vx = cancelled ? 0 : (last.x - first.x) / dt;
    const vy = cancelled ? 0 : (last.y - first.y) / dt;
    const dy = e.clientY - g.y0;

    if (!g.axis) {
      // a tap: a photo at the side comes to the middle, a tap beside the photos closes
      if (!cancelled && g.k === null) return void close();
      if (!cancelled && g.k !== null && g.k !== Math.round(g.p0)) return goTo(g.k);
      return goTo(Math.round(pos.get()));
    }
    if (g.axis === "x") {
      const s = step.get();
      const from0 = Math.round(g.p0);
      let t = Math.round(pos.get() - (vx * 0.16) / s);
      if (t === from0 && Math.abs(vx) > 300) t -= Math.sign(vx);
      // one photo per swipe; only a really hard fling runs on through two or three
      const reach = 1 + Math.min(2, Math.floor(Math.max(0, Math.abs(vx) - 1400) / 900));
      t = Math.max(from0 - reach, Math.min(from0 + reach, t));
      return goTo(t, -vx / s);
    }
    if (!cancelled && (Math.abs(dy) > 120 || Math.abs(vy) > 700)) return void close(vy);
    const spring = { type: "spring", stiffness: 420, damping: 22 } as const;
    flights.current = [animate(fly.y, 0, { ...spring, velocity: vy }), animate(fly.scale, 1, spring), animate(pull, 0, { duration: 0.25 })];
  };
  const onWheel = (e: WheelEvent) => {
    // a sideways swipe on a trackpad: one photo per gesture
    if (Math.abs(e.deltaX) < Math.abs(e.deltaY) || Math.abs(e.deltaX) < 24) return;
    if (e.timeStamp - wheel.current < 420) return;
    wheel.current = e.timeStamp;
    by(e.deltaX > 0 ? 1 : -1);
  };

  const near = n > 1 ? [-2, -1, 0, 1, 2].map((o) => at + o) : [at];

  return (
    <div className="cf" role="dialog" aria-modal="true" aria-label={plain(d.home.gallery.title)} data-lenis-prevent>
      <motion.div className="cf-backdrop" style={{ opacity: backdrop }} aria-hidden />
      <div className="cf-stage" onPointerDown={down} onPointerMove={move} onPointerUp={(e) => up(e)} onPointerCancel={(e) => up(e, true)} onWheel={onWheel}>
        {near.map((k) => (
          <Slot key={k} k={k} shot={shots[mod(k, n)]} pos={pos} step={step} reveal={reveal} pull={pull} flight={k === at ? fly : still} slots={slots.current} />
        ))}
      </div>

      <motion.button ref={closeBtn} type="button" onClick={() => void close()} aria-label={d.home.gallery.close} className="cf-close" style={{ opacity: chrome }}>
        <Icon name="x" size={22} />
      </motion.button>
      <motion.div className="cf-bar" style={{ opacity: chrome }}>
        <button type="button" onClick={() => by(-1)} aria-label={d.home.gallery.prev} className="cf-arrow">
          <Icon name="arrowLeft" size={20} />
        </button>
        <span className="eyebrow tnum cf-count" aria-live="polite">
          {cur + 1} / {n}
        </span>
        <button type="button" onClick={() => by(1)} aria-label={d.home.gallery.next} className="cf-arrow">
          <Icon name="arrow" size={20} />
        </button>
      </motion.div>
    </div>
  );
}

/** One place in the cover flow. Everything it does is read from its distance to `pos`. */
const Slot = memo(function Slot({ k, shot, pos, step, reveal, pull, flight, slots }: { k: number; shot: Shot; pos: MotionValue<number>; step: MotionValue<number>; reveal: MotionValue<number>; pull: MotionValue<number>; flight: Flight; slots: Map<number, HTMLDivElement> }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    slots.set(k, el);
    return () => {
      if (slots.get(k) === el) slots.delete(k);
    };
  }, [k, slots]);
  const x = useTransform([pos, step], ([p, s]: number[]) => {
    const r = k - p;
    const a = Math.abs(r);
    return Math.sign(r) * s * (Math.min(a, 1) + 0.42 * Math.max(a - 1, 0));
  });
  const scale = useTransform(pos, (p) => {
    const a = Math.abs(k - p);
    return 1 - 0.28 * Math.min(a, 1) - 0.1 * Math.max(a - 1, 0);
  });
  // the ones at the side turn to face the middle
  const rotateY = useTransform(pos, (p) => -Math.sign(k - p) * 38 * Math.min(Math.abs(k - p), 1));
  const zIndex = useTransform(pos, (p) => 50 - Math.round(Math.abs(k - p) * 10));
  // the far ones fade before they leave the window; the side ones come in with the backdrop
  const opacity = useTransform([pos, reveal, pull], ([p, rv, pl]: number[]) => {
    const a = Math.abs(k - p);
    const side = clamp01(a / 0.6);
    return clamp01((2.2 - a) / 0.7) * (1 - side + side * rv * (1 - pl));
  });
  // the cover effect: sharp in the middle; the blurred copy underneath shows as it moves aside
  const sharp = useTransform(pos, (p) => 1 - clamp01((Math.abs(k - p) - 0.04) / 0.72));

  return (
    <motion.div ref={ref} data-k={k} className="cf-slot" style={{ x, scale, rotateY, zIndex, opacity, ["--r" as string]: String(num(shot.ratio)) }}>
      <motion.div className="cf-pic" style={{ x: flight.x, y: flight.y, scale: flight.scale, rotate: flight.rotate, opacity: flight.opacity }}>
        <Image src={shot.src} alt="" fill sizes="48px" className="cf-soft" draggable={false} loading="eager" />
        <motion.div className="cf-sharp" style={{ opacity: sharp }}>
          <Image src={shot.src} alt="" fill sizes="(max-width: 767px) 78vw, 60vw" className="object-cover" draggable={false} loading="eager" />
        </motion.div>
      </motion.div>
    </motion.div>
  );
});
