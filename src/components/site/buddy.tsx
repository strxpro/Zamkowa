"use client";
import { AnimatePresence, animate, cancelFrame, frame, motion, useMotionValue, useReducedMotion, useSpring, useTransform, type MotionValue, type PanInfo } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useI18n } from "@/components/i18n";
import { useCart } from "@/components/order/cart";
import { Icon } from "@/components/ui/icon";
import { Mascot, type Mood } from "./mascot";
import "./buddy.css";

const STORE = "zk_buddy"; // where he was dropped, for this visit
const HELLO = "zk_buddy_hi"; // he greets a guest once per visit
const MARGIN = 8; // px he keeps from the screen edges

/* a throw: he slides on, loses speed, and the screen edges push him back like soft cushions */
const MAX_SPEED = 2600; // px/s
const FRICTION = 2.2; // 1/s: how fast a slide dies out…
const GRIP = 240; // …px/s² on top of it, so the slide ends instead of creeping on
const WALL_K = 4200; // edge stiffness…
const WALL_C = 38; // …and damping: he comes back with about a third of his speed
const REST = 16; // px/s: slower than this, he has landed
const LEAN = 0.022; // degrees of lean per px/s: carried or flying, his feet trail behind

/* a shake: a "stroke" is a movement in one direction. A reversal counts when the stroke before it
   was long and fast enough; enough of them in a short time and his head starts to spin. */
const SHAKE = {
  slack: 8, // px back before a change of direction is believed (ignores a trembling finger)
  stroke: 36, // px: a shorter stroke is not a shake
  speed: 520, // px/s: a slower stroke is not a shake
  window: 1200, // ms in which the reversals have to happen
  count: 4, // that many reversals: two full back-and-forths
  calm: 800, // ms without a new reversal and the spinning stops
};
const STARS = 3100; // ms: the stars circle for 2.5 s (the mascot counts), then fade

type Bounds = { minX: number; maxX: number; minY: number; maxY: number };
type Pop = { left: number; width: number; up: boolean; edge: number; tail: number; room: number; focus: boolean };
type Axis = { dir: -1 | 0 | 1; from: number; fromT: number; peak: number; peakT: number; turns: number[] };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const newAxis = (): Axis => ({ dir: 0, from: 0, fromT: 0, peak: 0, peakT: 0, turns: [] });

/** Feeds one pointer coordinate; true when a long, fast stroke has just ended in a reversal. */
function reversed(a: Axis, p: number, now: number): boolean {
  if (a.dir === 0) {
    if (a.fromT === 0) {
      a.from = a.peak = p;
      a.fromT = a.peakT = now;
    } else if (Math.abs(p - a.from) > SHAKE.slack) {
      a.dir = p > a.from ? 1 : -1;
      a.peak = p;
      a.peakT = now;
    }
    return false;
  }
  if ((p - a.peak) * a.dir >= 0) {
    a.peak = p;
    a.peakT = now;
    return false;
  }
  if ((a.peak - p) * a.dir < SHAKE.slack) return false;
  // pulled back: the stroke from → peak is over
  const length = Math.abs(a.peak - a.from);
  const ms = Math.max(16, a.peakT - a.fromT);
  a.from = a.peak;
  a.fromT = a.peakT;
  a.dir = a.dir === 1 ? -1 : 1;
  a.peak = p;
  a.peakT = now;
  return length >= SHAKE.stroke && (length / ms) * 1000 >= SHAKE.speed;
}

/**
 * The knight as a companion: he stands in the lower right corner of every public page, can be
 * picked up, carried, thrown and shaken, and a tap opens three shortcuts (order, book, menu).
 * The ordering, booking and review pages have their own forms and their own mascot moments, so he
 * stays away from them.
 */
export function Buddy() {
  const pathname = usePathname();
  if (/\/(zamow|rezerwacja|opinie)(\/|$)/.test(pathname)) return null;
  return <Companion pathname={pathname} />;
}

function Companion({ pathname }: { pathname: string }) {
  const { d, href, locale } = useI18n();
  const b = d.common.buddy;
  const cart = useCart();
  const reduce = useReducedMotion() ?? false;
  const btn = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const bubbleId = useId();

  // position: an offset from his corner. Motion values only: nothing here re-renders per frame.
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  // he hangs like a pendulum: the body leans with the speed, the legs follow later and swing further
  const lean = useMotionValue(0);
  const tilt = useSpring(lean, { stiffness: 170, damping: 8, mass: 0.9 });
  const lag = useSpring(lean, { stiffness: 70, damping: 4.5 });
  const swing = useTransform(() => clamp((lag.get() - tilt.get()) * 1.15, -40, 40));
  // 0 on the floor, 1 in the air
  const lift = useSpring(0, { stiffness: 420, damping: 30 });
  const bodyScale = useTransform(lift, [0, 1], [1, 1.1]);
  const shadowScale = useTransform(lift, [0, 1], [1, 0.6]);
  const shadowOpacity = useTransform(lift, [0, 1], [1, 0.45]);
  const shadowY = useTransform(lift, [0, 1], [0, 10]);
  const squashX = useMotionValue(1);
  const squashY = useMotionValue(1);

  const [ready, setReady] = useState(false);
  const [held, setHeld] = useState(false);
  const [spin, setSpin] = useState(false);
  const [dizzy, setDizzy] = useState(false);
  const [jump, setJump] = useState(false);
  const [box, setBox] = useState<Bounds | null>(null);
  const [pop, setPop] = useState<Pop | null>(null);
  const [wide, setWide] = useState(false);
  const [notice, setNotice] = useState(0);

  const bounds = useRef<Bounds>({ minX: 0, maxX: 0, minY: 0, maxY: 0 });
  const sim = useRef({ on: false, vx: 0, vy: 0, ox: 0, oy: 0 });
  const shake = useRef({ x: newAxis(), y: newAxis() });
  const flags = useRef({ dragging: false, moved: false, caught: false, swallow: false, placed: false, shown: false, spinning: false, dizzy: false });
  const timers = useRef<{ calm?: ReturnType<typeof setTimeout>; clear?: ReturnType<typeof setTimeout>; jump?: ReturnType<typeof setTimeout> }>({});

  const measure = useCallback(() => {
    const el = btn.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const left = r.left - x.get();
    const top = r.top - y.get();
    const head = document.querySelector<HTMLElement>("header")?.offsetHeight ?? 0;
    const next: Bounds = {
      minX: Math.min(0, MARGIN - left),
      maxX: Math.max(0, document.documentElement.clientWidth - MARGIN - r.width - left),
      minY: Math.min(0, head + MARGIN - top),
      maxY: 0,
    };
    bounds.current = next;
    setBox((was) => (was && was.minX === next.minX && was.maxX === next.maxX && was.minY === next.minY ? was : next));
    return next;
  }, [x, y]);

  // read through a ref, so a change of the setting never restarts a throw in flight
  const calm = useRef(reduce);
  useEffect(() => {
    calm.current = reduce;
  }, [reduce]);

  /** back on the floor: he straightens up, lands with a small squash and remembers the spot */
  const land = useCallback(
    (thud: boolean) => {
      lift.set(0);
      lean.set(0);
      if (thud && !calm.current) {
        animate(squashY, [1, 0.86, 1.05, 1], { duration: 0.45, ease: "easeOut" });
        animate(squashX, [1, 1.1, 0.97, 1], { duration: 0.45, ease: "easeOut" });
      }
      try {
        sessionStorage.setItem(STORE, JSON.stringify({ x: Math.round(x.get()), y: Math.round(y.get()) }));
      } catch {
        // private mode: he simply starts from his corner next time
      }
    },
    [lean, lift, squashX, squashY, x, y],
  );

  /** one frame of a throw */
  const step = useCallback(
    ({ delta }: { delta: number }) => {
      const s = sim.current;
      const edge = bounds.current;
      let dt = Math.min(delta || 16, 34) / 1000; // a long frame (or a tab coming back) must not launch him
      const n = Math.ceil(dt / 0.008);
      dt /= n;
      let px = x.get();
      let py = y.get();
      let ox = 0;
      let oy = 0;
      for (let i = 0; i < n; i++) {
        ox = px < edge.minX ? px - edge.minX : px > edge.maxX ? px - edge.maxX : 0;
        oy = py < edge.minY ? py - edge.minY : py > edge.maxY ? py - edge.maxY : 0;
        if (ox) s.vx += (-WALL_K * ox - WALL_C * s.vx) * dt;
        if (oy) s.vy += (-WALL_K * oy - WALL_C * s.vy) * dt;
        const speed = Math.hypot(s.vx, s.vy);
        const keep = speed > 0 ? Math.max(0, speed * Math.exp(-FRICTION * dt) - GRIP * dt) / speed : 0;
        s.vx *= keep;
        s.vy *= keep;
        px += s.vx * dt;
        py += s.vy * dt;
      }
      // he meets an edge at speed: squeezed for a moment along the way he came
      if (ox && !s.ox && Math.abs(s.vx) > 260) animate(squashX, [1, 0.84, 1.06, 1], { duration: 0.4, ease: "easeOut" });
      if (oy && !s.oy && Math.abs(s.vy) > 260) animate(squashY, [1, 0.84, 1.06, 1], { duration: 0.4, ease: "easeOut" });
      s.ox = ox;
      s.oy = oy;
      x.set(px);
      y.set(py);
      lean.set(clamp(s.vx * LEAN, -34, 34));
      if (Math.hypot(s.vx, s.vy) < REST && Math.abs(ox) < 0.5 && Math.abs(oy) < 0.5) {
        cancelFrame(step);
        s.on = false;
        land(true);
      }
    },
    [land, lean, squashX, squashY, x, y],
  );

  const halt = useCallback(() => {
    if (!sim.current.on) return false;
    cancelFrame(step);
    sim.current.on = false;
    return true;
  }, [step]);

  // restore where he was left, keep him on screen when the window changes
  useEffect(() => {
    const edge = measure();
    if (edge) {
      try {
        const saved: unknown = JSON.parse(sessionStorage.getItem(STORE) ?? "null");
        if (saved && typeof saved === "object" && "x" in saved && "y" in saved && typeof saved.x === "number" && typeof saved.y === "number") {
          x.set(clamp(saved.x, edge.minX, edge.maxX));
          y.set(clamp(saved.y, edge.minY, edge.maxY));
          flags.current.placed = true;
        }
      } catch {
        // nothing saved, or storage is off
      }
    }
    setReady(true);
    const media = matchMedia("(min-width: 768px)");
    const fit = () => {
      setWide(media.matches);
      const now = measure();
      if (!now || sim.current.on || flags.current.dragging) return;
      x.set(clamp(x.get(), now.minX, now.maxX));
      y.set(clamp(y.get(), now.minY, now.maxY));
    };
    setWide(media.matches);
    window.addEventListener("resize", fit);
    media.addEventListener("change", fit);
    const t = timers.current;
    return () => {
      window.removeEventListener("resize", fit);
      media.removeEventListener("change", fit);
      cancelFrame(step);
      clearTimeout(t.calm);
      clearTimeout(t.clear);
      clearTimeout(t.jump);
    };
  }, [measure, step, x, y]);

  const hop = useCallback(() => {
    clearTimeout(timers.current.jump);
    setJump(true);
    timers.current.jump = setTimeout(() => setJump(false), 950);
  }, []);

  // the first time in a visit he hops, so the guest notices him
  useEffect(() => {
    if (!ready || reduce) return;
    try {
      if (sessionStorage.getItem(HELLO)) return;
    } catch {
      return;
    }
    const t = setTimeout(() => {
      try {
        sessionStorage.setItem(HELLO, "1");
      } catch {
        // he will just say hello again
      }
      hop();
    }, 1400);
    return () => clearTimeout(t);
  }, [ready, reduce, hop]);

  // The owner's notice (a direct child of <body>, role="status"), the basket shortcut of the menu
  // page and the tabs of the home hero sit in his corner. Until the guest has put him somewhere
  // himself, he stands just above them.
  useEffect(() => {
    const look = () => {
      const el = document.querySelector<HTMLElement>('body > [role="status"]');
      setNotice(el ? el.offsetHeight + 14 : 0);
    };
    look();
    const mo = new MutationObserver(look);
    mo.observe(document.body, { childList: true });
    return () => mo.disconnect();
  }, []);
  const basket = wide && /\/menu(\/|$)/.test(pathname) && cart.ready && cart.count > 0 ? 82 : 0;
  // on a phone the first screen of the home page ends with a row of category tabs: he stands on it
  const hero = !wide && pathname === `/${locale}` ? 54 : 0;
  const avoid = Math.max(notice, basket, hero);
  useEffect(() => {
    const f = flags.current;
    if (!ready || f.placed || f.dragging || sim.current.on) return;
    const to = clamp(-avoid, bounds.current.minY, 0);
    // he appears already standing in the right place; later changes he walks
    if (reduce || !f.shown) y.set(to);
    else animate(y, to, { type: "spring", stiffness: 260, damping: 26 });
    f.shown = true;
  }, [avoid, ready, reduce, y]);

  /* ───── dizzy ───── */
  const endSpin = useCallback(() => {
    const f = flags.current;
    if (!f.spinning) return;
    f.spinning = false;
    clearTimeout(timers.current.calm);
    setSpin(false);
    clearTimeout(timers.current.clear);
    timers.current.clear = setTimeout(() => {
      f.dizzy = false;
      setDizzy(false);
    }, STARS);
  }, []);
  const keepSpinning = useCallback(() => {
    clearTimeout(timers.current.calm);
    timers.current.calm = setTimeout(endSpin, SHAKE.calm);
  }, [endSpin]);
  const startSpin = useCallback(() => {
    const f = flags.current;
    f.spinning = true;
    f.dizzy = true;
    clearTimeout(timers.current.clear);
    setSpin(true);
    setDizzy(true);
    keepSpinning();
  }, [keepSpinning]);

  /* ───── carried ───── */
  const onPointerDown = () => {
    const f = flags.current;
    f.moved = false;
    f.swallow = false;
    f.caught = halt(); // caught in mid-flight
  };
  const onPointerUp = () => {
    const f = flags.current;
    if (!f.caught || f.dragging) return;
    // a tap that only stopped him: put him down, do not open the bubble
    f.caught = false;
    f.swallow = true;
    land(true);
  };
  const onDragStart = () => {
    const f = flags.current;
    f.dragging = true;
    f.caught = false;
    shake.current = { x: newAxis(), y: newAxis() };
    setPop(null);
    setHeld(true);
    lift.set(1);
  };
  const onDrag = (_: unknown, info: PanInfo) => {
    const f = flags.current;
    if (!f.moved && Math.hypot(info.offset.x, info.offset.y) > 8) f.moved = true;
    if (!reduce) lean.set(clamp(info.velocity.x * LEAN, -34, 34));
    const now = performance.now();
    let turned = false;
    let shaken = false;
    for (const [a, p] of [
      [shake.current.x, info.point.x],
      [shake.current.y, info.point.y],
    ] as const) {
      if (reversed(a, p, now)) {
        a.turns.push(now);
        turned = true;
      }
      while (a.turns.length && now - a.turns[0] > SHAKE.window) a.turns.shift();
      if (a.turns.length >= SHAKE.count) shaken = true;
    }
    if (f.spinning) {
      if (turned) keepSpinning();
    } else if (shaken) startSpin();
  };
  const onDragEnd = (_: unknown, info: PanInfo) => {
    const f = flags.current;
    // motion would now ease him back inside its constraints; the throw below does that itself
    x.stop();
    y.stop();
    f.dragging = false;
    f.moved = false;
    f.placed = true;
    setHeld(false);
    endSpin();
    const edge = bounds.current;
    if (reduce) {
      x.set(clamp(x.get(), edge.minX, edge.maxX));
      y.set(clamp(y.get(), edge.minY, edge.maxY));
      land(false);
      return;
    }
    // a dizzy knight is put down, not thrown
    const k = f.dizzy ? 0.3 : 1;
    let vx = info.velocity.x * k;
    let vy = info.velocity.y * k;
    const speed = Math.hypot(vx, vy);
    if (speed > MAX_SPEED) {
      vx *= MAX_SPEED / speed;
      vy *= MAX_SPEED / speed;
    }
    sim.current = { on: true, vx, vy, ox: 0, oy: 0 };
    frame.update(step, true);
  };

  /* ───── tapped ───── */
  const onClick = (e: ReactMouseEvent) => {
    const f = flags.current;
    if (f.moved || f.swallow) {
      f.moved = false;
      f.swallow = false;
      return;
    }
    if (pop) {
      setPop(null);
      return;
    }
    const el = btn.current;
    if (!el) return;
    // the bubble opens towards the side that has room
    const r = el.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const width = Math.min(288, vw - 24);
    const cx = r.left + r.width / 2;
    const left = clamp(cx > vw / 2 ? r.right - width : r.left, 12, vw - 12 - width);
    const above = r.top - 22;
    const below = vh - r.bottom - 22;
    const up = above >= 330 || above >= below;
    setPop({ left, width, up, edge: up ? vh - r.top + 12 : r.bottom + 12, tail: clamp(cx - left, 30, width - 30), room: Math.max(150, up ? above : below), focus: e.detail === 0 });
    if (!reduce) hop();
  };

  // an open bubble closes on a tap elsewhere, on scrolling, on Escape and when the page changes
  useEffect(() => {
    if (!pop) return;
    const y0 = window.scrollY;
    const down = (e: PointerEvent) => {
      const t = e.target;
      if (t instanceof Node && (bubble.current?.contains(t) || btn.current?.contains(t))) return;
      setPop(null);
    };
    const scroll = () => {
      if (Math.abs(window.scrollY - y0) > 24) setPop(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setPop(null);
      btn.current?.focus();
    };
    document.addEventListener("pointerdown", down, true);
    window.addEventListener("scroll", scroll, { passive: true });
    document.addEventListener("keydown", key);
    if (pop.focus) bubble.current?.querySelector("a")?.focus();
    return () => {
      document.removeEventListener("pointerdown", down, true);
      window.removeEventListener("scroll", scroll);
      document.removeEventListener("keydown", key);
    };
  }, [pop]);
  useEffect(() => setPop(null), [pathname]);

  const mood: Mood = dizzy ? "dizzy" : jump ? "happy" : pop ? "wave" : "idle";
  const shut = () => setPop(null);

  return (
    <>
      <motion.button
        ref={btn}
        type="button"
        className="zk-buddy"
        data-ready={ready}
        data-held={held ? "" : undefined}
        aria-label={b.label}
        aria-haspopup="dialog"
        aria-expanded={pop !== null}
        aria-controls={pop ? bubbleId : undefined}
        style={{ x, y }}
        initial={false}
        animate={{ opacity: ready ? 1 : 0 }}
        transition={{ duration: 0.35 }}
        drag
        dragMomentum={false}
        dragElastic={0.16}
        dragConstraints={box ? { left: box.minX, right: box.maxX, top: box.minY, bottom: box.maxY } : undefined}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDragStart={onDragStart}
        onDrag={onDrag}
        onDragEnd={onDragEnd}
        onClick={onClick}
      >
        <Shadow scale={shadowScale} opacity={shadowOpacity} y={shadowY} />
        <motion.span className="zk-buddy-tilt" style={{ rotate: tilt }}>
          <motion.span className="zk-buddy-body" style={{ scale: bodyScale, scaleX: squashX, scaleY: squashY }}>
            <Mascot mood={mood} held={held} spin={spin} swing={swing} shadow={false} />
          </motion.span>
        </motion.span>
      </motion.button>

      <AnimatePresence>
        {pop && (
          <motion.div
            ref={bubble}
            id={bubbleId}
            role="dialog"
            aria-label={b.label}
            data-theme="paper"
            data-up={pop.up}
            className="zk-bubble"
            style={{ left: pop.left, width: pop.width, [pop.up ? "bottom" : "top"]: pop.edge, originX: `${pop.tail}px`, originY: pop.up ? 1 : 0 }}
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: pop.up ? 10 : -10 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.14 } }}
            transition={reduce ? { duration: 0.15 } : { type: "spring", duration: 0.34, bounce: 0.24 }}
          >
            <div className="zk-bubble-in" style={{ maxHeight: pop.room }}>
              <p className="zk-bubble-hi">{b.hi}</p>
              <Link href={href("/zamow")} className="btn btn-block" onClick={shut}>
                <Icon name="bag" size={20} />
                {b.order}
              </Link>
              <Link href={href("/rezerwacja")} className="btn btn-soft btn-block" onClick={shut}>
                <Icon name="calendar" size={20} />
                {b.reserve}
              </Link>
              <Link href={href("/menu")} className="btn btn-soft btn-block" onClick={shut}>
                <Icon name="utensils" size={20} />
                {b.menu}
              </Link>
              <p className="zk-bubble-hint">{b.hint}</p>
            </div>
            <span aria-hidden className="zk-bubble-tail" style={{ left: pop.tail }} />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function Shadow({ scale, opacity, y }: { scale: MotionValue<number>; opacity: MotionValue<number>; y: MotionValue<number> }) {
  return <motion.span aria-hidden className="zk-buddy-shadow" style={{ scale, opacity, y }} />;
}
