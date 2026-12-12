"use client";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform, type MotionValue, type Transition } from "motion/react";
import { memo, useEffect, useId, useRef, useState } from "react";
import "./mascot.css";

export type Mood = "idle" | "happy" | "shy" | "oops" | "wave" | "sleep" | "dizzy";

type Props = {
  mood?: Mood;
  className?: string;
  /** the eyes (and a little of the face) follow the pointer */
  follow?: boolean;
  /** carried by a finger (see Buddy): he looks up at the hand and his legs hang loose */
  held?: boolean;
  /** being shaken: the helmet spins on his shoulders */
  spin?: boolean;
  /** degrees: the loose parts (legs, plume, arms) swing by it while he is carried */
  swing?: MotionValue<number>;
  /** the ground shadow; Buddy draws its own, which stays on the floor when he is lifted */
  shadow?: boolean;
};

const spring: Transition = { type: "spring", stiffness: 260, damping: 18 };
const still = { duration: 0 };

/** an origin in the drawing's own units (viewBox 200 × 220), stable while the parts move */
const at = (x: number, y: number) => ({ transformBox: "view-box", originX: `${x}px`, originY: `${y}px` }) as const;

/** an Archimedean spiral: the eye of a dizzy knight */
function spiral(cx: number, cy: number): string {
  let d = "";
  for (let i = 0; i <= 44; i++) {
    const t = i / 44;
    const a = t * 2.2 * Math.PI * 2;
    const r = 0.8 + t * 8.8;
    d += `${i ? "L" : "M"}${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
  }
  return d;
}
const SPIRAL_L = spiral(84, 79);
const SPIRAL_R = spiral(116, 79);

/** a five-pointed star around 0,0 */
const STAR = (() => {
  let d = "";
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 5.2 : 11.4;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    d += `${i ? "L" : "M"}${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
  }
  return `${d}Z`;
})();

/** three stars on a flat ring over the helmet: nearer ones are bigger and lower */
const ORBIT = [0, 1, 2].map((k) => {
  const x: number[] = [];
  const y: number[] = [];
  const scale: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 2 + (k * Math.PI * 2) / 3;
    x.push(100 + Math.cos(a) * 50);
    y.push(14 + Math.sin(a) * 11);
    scale.push(0.9 + 0.45 * ((Math.sin(a) + 1) / 2));
  }
  return { x, y, scale };
});

function Stop({ o, c, a }: { o: number; c: string; a?: number }) {
  return <stop offset={o} style={{ stopColor: c, stopOpacity: a }} />;
}

/** Every gradient of the drawing. They never change, so React skips them when the pose does. */
const Paints = memo(function Paints({ uid }: { uid: string }) {
  const id = (n: string) => `zk${uid}${n}`;
  return (
    <defs>
      <radialGradient id={id("gs")}>
        <Stop o={0} c="var(--c-ink)" a={0.44} />
        <Stop o={0.55} c="var(--c-ink)" a={0.2} />
        <Stop o={1} c="var(--c-ink)" a={0} />
      </radialGradient>
      <radialGradient id={id("ao")}>
        <Stop o={0} c="var(--c-ink)" a={0.55} />
        <Stop o={0.6} c="var(--c-ink)" a={0.22} />
        <Stop o={1} c="var(--c-ink)" a={0} />
      </radialGradient>
      <radialGradient id={id("spec")}>
        <Stop o={0} c="#fff" a={0.95} />
        <Stop o={0.5} c="#fff" a={0.4} />
        <Stop o={1} c="#fff" a={0} />
      </radialGradient>
      {/* helmet: a lime-white sphere, lit from the upper left */}
      <radialGradient id={id("helm")} cx="0.34" cy="0.27" r="0.82">
        <Stop o={0} c="#fff" />
        <Stop o={0.3} c="var(--c-paper)" />
        <Stop o={0.68} c="var(--c-cream)" />
        <Stop o={1} c="#b79f82" />
      </radialGradient>
      <radialGradient id={id("dusk")} cx="0.3" cy="0.24" r="1">
        <Stop o={0.6} c="#4a2a1c" a={0} />
        <Stop o={1} c="#4a2a1c" a={0.34} />
      </radialGradient>
      <linearGradient id={id("visor")} x1="0" y1="0" x2="0" y2="1">
        <Stop o={0} c="#0b0607" />
        <Stop o={1} c="#31252a" />
      </linearGradient>
      <radialGradient id={id("eye")} cx="0.4" cy="0.35" r="0.75">
        <Stop o={0.45} c="#fff" />
        <Stop o={1} c="#e6d8c3" />
      </radialGradient>
      <radialGradient id={id("blush")}>
        <Stop o={0} c="var(--c-rose)" a={0.95} />
        <Stop o={1} c="var(--c-rose)" a={0} />
      </radialGradient>
      <radialGradient id={id("tunic")} cx="0.26" cy="0.22" r="0.98">
        <Stop o={0} c="var(--c-neon-red)" />
        <Stop o={0.42} c="var(--c-wine)" />
        <Stop o={1} c="var(--c-wine-deep)" />
      </radialGradient>
      <linearGradient id={id("plume")} x1="0.1" y1="0" x2="0.85" y2="1">
        <Stop o={0} c="var(--c-neon-red)" />
        <Stop o={0.5} c="var(--c-wine)" />
        <Stop o={1} c="var(--c-wine-deep)" />
      </linearGradient>
      <linearGradient id={id("sleeve")} x1="0" y1="0" x2="1" y2="1">
        <Stop o={0} c="var(--c-neon-red)" />
        <Stop o={0.5} c="var(--c-wine)" />
        <Stop o={1} c="var(--c-wine-deep)" />
      </linearGradient>
      <linearGradient id={id("gold")} x1="0" y1="0" x2="1" y2="1">
        <Stop o={0} c="#ffe9b4" />
        <Stop o={0.45} c="var(--c-oak)" />
        <Stop o={1} c="#8a5f22" />
      </linearGradient>
      <linearGradient id={id("leg")} x1="0" y1="0" x2="0.6" y2="1">
        <Stop o={0} c="#161042" />
        <Stop o={0.5} c="var(--c-navy)" />
        <Stop o={1} c="#5b50c6" />
      </linearGradient>
      <linearGradient id={id("boot")} x1="0.2" y1="0" x2="0.7" y2="1">
        <Stop o={0} c="#8a7379" />
        <Stop o={0.45} c="#3a2b2f" />
        <Stop o={1} c="var(--c-ink)" />
      </linearGradient>
      <linearGradient id={id("wood")} x1="0" y1="0" x2="1" y2="0">
        <Stop o={0} c="var(--c-sand)" />
        <Stop o={0.45} c="var(--c-oak)" />
        <Stop o={1} c="#7a4d21" />
      </linearGradient>
      <linearGradient id={id("blade")} x1="0.1" y1="0" x2="0.9" y2="1">
        <Stop o={0} c="#f8dcae" />
        <Stop o={0.5} c="var(--c-oak)" />
        <Stop o={1} c="#96652f" />
      </linearGradient>
      <radialGradient id={id("glove")} cx="0.35" cy="0.3" r="0.8">
        <Stop o={0} c="#fff" />
        <Stop o={0.5} c="var(--c-paper)" />
        <Stop o={1} c="#c4ad90" />
      </radialGradient>
      <radialGradient id={id("crust")} cx="0.33" cy="0.28" r="0.85">
        <Stop o={0} c="#ffe09a" />
        <Stop o={0.5} c="#e2a243" />
        <Stop o={1} c="#9c5c1a" />
      </radialGradient>
      <radialGradient id={id("cheese")} cx="0.36" cy="0.3" r="0.8">
        <Stop o={0} c="#fff3c2" />
        <Stop o={0.6} c="#f5d47c" />
        <Stop o={1} c="#dba843" />
      </radialGradient>
      <radialGradient id={id("pep")} cx="0.35" cy="0.3" r="0.8">
        <Stop o={0} c="#ee6a4c" />
        <Stop o={0.55} c="var(--c-brick)" />
        <Stop o={1} c="var(--c-wine-deep)" />
      </radialGradient>
      <radialGradient id={id("star")} cx="0.4" cy="0.35" r="0.75">
        <Stop o={0} c="#fff6cf" />
        <Stop o={0.55} c="#ffcf4a" />
        <Stop o={1} c="#ea991a" />
      </radialGradient>
      <clipPath id={id("head")}>
        <circle cx="100" cy="78" r="51.4" />
      </clipPath>
      <clipPath id={id("body")}>
        <path d="M57 127C62 107 138 107 143 127L150 163C151 173 128 182 100 182C72 182 49 173 50 163Z" />
      </clipPath>
    </defs>
  );
});

/**
 * "Rycerz Zamkowy" — the little knight of ulica Zamkowa. His shield is a pizza and his lance is a
 * pizza peel. He is a flat SVG drawn like a soft vinyl toy: every volume is a gradient lit from the
 * upper left (as every wall on the site), with a rim light, a specular glint, bounce light on the
 * shaded side and contact shade where parts overlap. No filters, so he stays cheap to paint.
 *
 * A small state machine drives him (the idea of a Rive character, with no runtime to download):
 * he breathes and blinks on his own, his eyes follow the pointer, and `mood` switches the pose —
 * happy (jumps), shy (peeks over the pizza), oops (shakes his head), wave, sleep (when the
 * restaurant is closed), dizzy (spiral eyes, a wobble, three stars that circle and fade).
 */
export function Mascot({ mood = "idle", className = "", follow = true, held = false, spin = false, swing, shadow = true }: Props) {
  const ref = useRef<SVGSVGElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const url = (n: string) => `url(#zk${uid}${n})`;
  const reduce = useReducedMotion();

  const px = useSpring(0, { stiffness: 180, damping: 16 });
  const py = useSpring(0, { stiffness: 180, damping: 16 });
  // the face turns a little with the eyes, the plume a little the other way: a hint of depth
  const fx = useTransform(px, (v) => v * 0.5);
  const fy = useTransform(py, (v) => v * 0.4);
  const bx = useTransform(px, (v) => v * -0.35);

  const rest = useMotionValue(0);
  const sw = swing ?? rest;
  const legL = useTransform(sw, (v) => v);
  const legR = useTransform(sw, (v) => v * 0.72);
  const loose = useTransform(sw, (v) => v * 0.45);
  const arms = useTransform(sw, (v) => v * 0.22);

  const asleep = mood === "sleep";
  const shy = mood === "shy";
  const happy = mood === "happy";
  const dizzy = mood === "dizzy";
  const away = asleep || dizzy || held;

  // eyes follow the pointer (or the last touch); at most one measurement per frame
  useEffect(() => {
    if (!follow || away) {
      px.set(0);
      py.set(held ? -3.2 : 0);
      return;
    }
    let raf = 0;
    let cx = 0;
    let cy = 0;
    const look = () => {
      raf = 0;
      const el = ref.current;
      if (!el || el.hasAttribute("data-paused")) return;
      const r = el.getBoundingClientRect();
      const dx = cx - (r.left + r.width / 2);
      const dy = cy - (r.top + r.height * 0.36);
      const d = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, d / 240);
      px.set((dx / d) * 4.5 * reach);
      py.set((dy / d) * 3.5 * reach);
    };
    const move = (e: PointerEvent) => {
      cx = e.clientX;
      cy = e.clientY;
      if (!raf) raf = requestAnimationFrame(look);
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", move, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", move);
    };
  }, [follow, away, held, px, py]);

  // nothing loops while he is off screen or the tab is hidden
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let seen = true;
    const apply = () => el.toggleAttribute("data-paused", !seen || document.hidden);
    const io = new IntersectionObserver((entries) => {
      seen = entries[entries.length - 1].isIntersecting;
      apply();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", apply);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", apply);
    };
  }, []);

  // the stars come when he stops spinning, circle for a moment and fade
  const [stars, setStars] = useState(false);
  useEffect(() => {
    if (!dizzy || spin) {
      setStars(false);
      return;
    }
    setStars(true);
    const t = setTimeout(() => setStars(false), 2500);
    return () => clearTimeout(t);
  }, [dizzy, spin]);

  const jump = happy && !reduce;
  const eyes = dizzy ? "spiral" : asleep ? "closed" : happy ? "smile" : "open";

  return (
    <svg ref={ref} viewBox="0 0 200 220" className={`zk-knight block h-auto w-full overflow-visible ${className}`} role="img" aria-label="Rycerz Zamkowy" data-mood={mood} data-held={held ? "" : undefined} data-spin={spin ? "" : undefined}>
      <Paints uid={uid} />

      {/* ground shadow: falls a little to the right, shrinks when he leaves the floor */}
      {shadow && (
        <motion.ellipse
          cx="103"
          cy="207"
          rx="60"
          ry="9.5"
          fill={url("gs")}
          style={at(103, 207)}
          animate={jump ? { scale: [1, 0.7, 1, 0.85, 1, 1], opacity: [1, 0.55, 1, 0.75, 1, 1] } : { scale: held ? 0.6 : 1, opacity: held ? 0.5 : 1 }}
          transition={jump ? { duration: 0.95, times: [0, 0.25, 0.5, 0.72, 0.9, 1], ease: "easeOut" } : spring}
        />
      )}

      <motion.g
        style={at(100, 206)}
        animate={jump ? { y: [0, -26, 0, -12, 0, 0], scaleY: [1, 1.04, 0.9, 1.02, 0.95, 1], scaleX: [1, 0.98, 1.08, 0.99, 1.04, 1] } : { y: 0, scaleY: 1, scaleX: 1 }}
        transition={jump ? { duration: 0.95, times: [0, 0.25, 0.5, 0.72, 0.9, 1], ease: "easeOut" } : spring}
      >
        <g className="zk-breathe">
          {/* legs: navy hose, soot boots */}
          <motion.g style={at(87, 172)} animate={{ rotate: held ? 9 : 0 }} transition={spring}>
            <motion.g style={{ rotate: legL, ...at(87, 170) }}>
              <rect x="76" y="160" width="22" height="38" rx="11" fill={url("leg")} />
              <rect x="66" y="189" width="34" height="17" rx="8.5" fill={url("boot")} />
              <ellipse cx="77" cy="193.4" rx="7" ry="2.2" fill="#fff" opacity="0.34" />
            </motion.g>
          </motion.g>
          <motion.g style={at(113, 172)} animate={{ rotate: held ? -9 : 0 }} transition={spring}>
            <motion.g style={{ rotate: legR, ...at(113, 170) }}>
              <rect x="102" y="160" width="22" height="38" rx="11" fill={url("leg")} />
              <rect x="100" y="189" width="34" height="17" rx="8.5" fill={url("boot")} />
              <ellipse cx="110" cy="193.4" rx="7" ry="2.2" fill="#fff" opacity="0.34" />
            </motion.g>
          </motion.g>

          {/* lance: a pizza peel, in the right hand */}
          <motion.g style={at(166, 151)} animate={{ rotate: happy ? -14 : held ? -9 : 0 }} transition={spring}>
            <motion.g style={{ rotate: arms, ...at(142, 128) }}>
              <g className="zk-peel-loop">
                <rect x="162.4" y="92" width="7.6" height="97" rx="3.8" fill={url("wood")} />
                <rect x="148" y="42" width="37" height="56" rx="16" fill={url("blade")} />
                <rect x="153" y="47" width="27" height="46" rx="12" fill="#fff" opacity="0.16" />
                <path d="M152.4 71V58.5a13.6 13.6 0 0 1 11-13.3" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" fill="none" opacity="0.7" />
                <path d="M181 70v12a13.6 13.6 0 0 1-11 13.3" stroke="#5f3a14" strokeWidth="2.4" strokeLinecap="round" fill="none" opacity="0.32" />
                <path d="M141 127L165 149" stroke={url("sleeve")} strokeWidth="17" strokeLinecap="round" fill="none" />
                <path d="M141.5 121.5L158 136.5" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" fill="none" opacity="0.22" />
                <circle cx="166" cy="151" r="11.6" fill={url("glove")} />
                <ellipse cx="162" cy="146.4" rx="4.2" ry="2.6" transform="rotate(-35 162 146.4)" fill="#fff" opacity="0.85" />
              </g>
            </motion.g>
          </motion.g>

          {/* tunic in the red of the logo, a belt, the Z on the buckle */}
          <path d="M57 127C62 107 138 107 143 127L150 163C151 173 128 182 100 182C72 182 49 173 50 163Z" fill={url("tunic")} />
          <g clipPath={url("body")}>
            {/* the helmet's shade on the shoulders */}
            <ellipse cx="102" cy="129" rx="48" ry="15" fill={url("ao")} />
            {/* the pizza's shade on his side */}
            <motion.ellipse cx="54" cy="156" rx="22" ry="30" fill={url("ao")} animate={{ opacity: shy || happy ? 0 : 0.9 }} transition={{ duration: 0.25 }} />
            <path d="M52.2 150.5C72 161 128 161 147.8 150.5L149.7 160.5C128 172 72 172 50.3 160.5Z" fill={url("gold")} />
            <path d="M53 152.1C73.5 162.5 126.5 162.5 147 152.1" stroke="#fff" strokeWidth="1.6" fill="none" opacity="0.5" />
          </g>
          <path d="M90 145.5h20v11.5q0 10-10 14.2q-10-4.2-10-14.2Z" fill={url("gold")} stroke="var(--c-wine-deep)" strokeWidth="1.3" strokeOpacity="0.55" />
          <path d="M95.6 151.2h8.8l-8.8 12h8.8" stroke="var(--c-wine)" strokeWidth="2.7" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M139.5 135L145.8 161" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" fill="none" opacity="0.14" />

          {/* head */}
          <motion.g
            style={at(100, 126)}
            animate={
              mood === "oops" && !reduce
                ? { rotate: [0, -10, 10, -8, 8, 0], y: 0 }
                : asleep
                  ? { rotate: 8, y: 3 }
                  : dizzy && !spin && !reduce
                    ? { rotate: [0, 9, -8, 6, -4, 0, 0, -11, 11, -9, 7, 0], y: 0 }
                    : { rotate: 0, y: 0 }
            }
            transition={mood === "oops" ? { duration: 0.6 } : dizzy && !spin ? { duration: 2.3, times: [0, 0.12, 0.26, 0.4, 0.52, 0.62, 0.7, 0.76, 0.82, 0.88, 0.94, 1], ease: "easeInOut" } : spring}
          >
            {/* plume */}
            <motion.g style={at(106, 37)} animate={{ rotate: asleep ? 16 : 0 }} transition={spring}>
              <motion.g style={{ rotate: loose, x: bx, ...at(106, 37) }}>
                <g className="zk-plume">
                  <path d="M93 37C82 8 116-12 146 4C158 10 162 22 156 27C144 15 126 20 119 41Z" fill={url("plume")} />
                  <path d="M97 23C99 8 118-2 138 3" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" fill="none" opacity="0.42" />
                  <path d="M152 23.5C142 14 127 19 121.5 32" stroke="var(--c-wine-deep)" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.5" />
                </g>
              </motion.g>
            </motion.g>

            {/* helmet */}
            <circle cx="100" cy="78" r="52" fill={url("helm")} />
            <circle cx="100" cy="78" r="52" fill={url("dusk")} />
            <circle cx="100" cy="78" r="51.3" fill="none" stroke="#7d6247" strokeWidth="1.4" opacity="0.4" />
            {/* bounce light on the shaded side, rim light on the lit one */}
            <path d="M146.9 90.6A48.5 48.5 0 0 1 112.6 124.9" stroke="#fff5e6" strokeWidth="2.4" strokeLinecap="round" fill="none" opacity="0.5" />
            <path d="M52.5 65.3A49.2 49.2 0 0 1 93.2 29.3" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.95" />
            <circle cx="57.5" cy="93" r="3.5" fill="#ac9578" />
            <circle cx="56.5" cy="92" r="1.2" fill="#fff" opacity="0.85" />
            <circle cx="142.5" cy="93" r="3.5" fill="#9c8468" />
            <circle cx="141.5" cy="92" r="1.2" fill="#fff" opacity="0.7" />
            <circle cx="104" cy="28.5" r="5.6" fill={url("gold")} />
            <circle cx="102.3" cy="26.6" r="1.6" fill="#fff" opacity="0.85" />

            {/* face: the visor and what looks out of it */}
            <g clipPath={url("head")}>
              <g className="zk-face">
                <motion.g style={{ x: fx, y: fy }}>
                  <rect x="57" y="55" width="86" height="48" rx="24" fill="#8f7758" opacity="0.5" />
                  <rect x="60.5" y="58.5" width="79" height="41" rx="20.5" fill={url("visor")} />
                  <path d="M72 59.2Q77 56.6 84 56.6H116Q123 56.6 128 59.2" stroke="#5c4733" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.4" />
                  <path d="M72 98.8Q77 101.5 84 101.5H116Q123 101.5 128 98.8" stroke="#fffaf0" strokeWidth="1.9" strokeLinecap="round" fill="none" opacity="0.8" />
                  {eyes === "open" && (
                    <g className="zk-blink">
                      <ellipse cx="84" cy="79" rx="10.5" ry="12" fill={url("eye")} />
                      <ellipse cx="116" cy="79" rx="10.5" ry="12" fill={url("eye")} />
                      <motion.g animate={{ y: shy ? -4 : 0 }} transition={spring}>
                        <motion.g style={{ x: px, y: py }}>
                          <circle cx="84" cy="80" r="5.7" fill="#140d0e" />
                          <circle cx="116" cy="80" r="5.7" fill="#140d0e" />
                          <circle cx="86.2" cy="77.6" r="2" fill="#fff" />
                          <circle cx="118.2" cy="77.6" r="2" fill="#fff" />
                          <circle cx="82.2" cy="82.6" r="0.9" fill="#fff" opacity="0.7" />
                          <circle cx="114.2" cy="82.6" r="0.9" fill="#fff" opacity="0.7" />
                        </motion.g>
                      </motion.g>
                    </g>
                  )}
                  {eyes === "smile" && <path d="M74.5 84Q84 70 93.5 84M106.5 84Q116 70 125.5 84" stroke="#fff6e8" strokeWidth="4.2" strokeLinecap="round" fill="none" />}
                  {eyes === "closed" && <path d="M75 77Q84 87 93 77M107 77Q116 87 125 77" stroke="#fff6e8" strokeWidth="3.6" strokeLinecap="round" fill="none" />}
                  {eyes === "spiral" && (
                    <g stroke="#fff6e8" strokeWidth="2.5" strokeLinecap="round" fill="none">
                      <path className="zk-spiral" d={SPIRAL_L} style={{ transformOrigin: "84px 79px" }} />
                      <path className="zk-spiral" d={SPIRAL_R} style={{ transformOrigin: "116px 79px" }} />
                    </g>
                  )}
                </motion.g>
              </g>
            </g>

            {/* specular glint */}
            <ellipse cx="73" cy="47" rx="17" ry="9.5" transform="rotate(-38 73 47)" fill={url("spec")} />
            <ellipse cx="66.5" cy="44.5" rx="6" ry="3.2" transform="rotate(-38 66.5 44.5)" fill="#fff" opacity="0.95" />
            <circle cx="80.5" cy="36" r="1.9" fill="#fff" opacity="0.9" />
            {/* blush */}
            <g opacity={happy || shy ? 1 : 0} style={{ transition: "opacity .3s" }}>
              <ellipse cx="68" cy="109" rx="9" ry="5.2" fill={url("blush")} />
              <ellipse cx="132" cy="109" rx="9" ry="5.2" fill={url("blush")} />
            </g>
          </motion.g>

          {/* shield: a pizza, on the left arm — he peeks over it when shy */}
          <motion.g style={{ rotate: arms, ...at(60, 128) }}>
            <motion.path d="M62 127L42 149" stroke={url("sleeve")} strokeWidth="17" strokeLinecap="round" fill="none" animate={{ d: shy ? "M62 127L84 108" : "M62 127L42 149" }} transition={spring} />
            <motion.g
              style={at(36, 152)}
              animate={shy ? { x: 61, y: -41, scale: 1.12, rotate: 12 } : happy ? { x: -4, y: -14, rotate: -18, scale: 1 } : held ? { x: -2, y: -7, rotate: -8, scale: 1 } : { x: 0, y: 0, scale: 1, rotate: 0 }}
              transition={spring}
            >
              <circle cx="36" cy="152" r="30" fill={url("crust")} />
              <circle cx="36" cy="152" r="24.4" fill="var(--c-brick)" />
              <circle cx="36" cy="152" r="22.4" fill={url("cheese")} />
              <circle cx="27" cy="144.5" r="5.7" fill={url("pep")} />
              <circle cx="46" cy="147.5" r="5.7" fill={url("pep")} />
              <circle cx="35" cy="163" r="5.7" fill={url("pep")} />
              <ellipse cx="38.5" cy="139" rx="5.2" ry="2.7" fill="#2f7a45" transform="rotate(-24 38.5 139)" />
              <ellipse cx="24.5" cy="157.5" rx="5.2" ry="2.7" fill="#2f7a45" transform="rotate(30 24.5 157.5)" />
              <ellipse cx="47.5" cy="160" rx="4.7" ry="2.5" fill="#2f7a45" transform="rotate(-50 47.5 160)" />
              <ellipse cx="27" cy="141" rx="9" ry="4.6" transform="rotate(-35 27 141)" fill={url("spec")} opacity="0.75" />
              <path d="M8.9 147.2A27.5 27.5 0 0 1 33.6 124.6" stroke="#fff6d8" strokeWidth="2.7" strokeLinecap="round" fill="none" opacity="0.85" />
              <path d="M63.1 156.8A27.5 27.5 0 0 1 38.4 179.4" stroke="#6b3a0c" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.3" />
            </motion.g>
          </motion.g>
        </g>

        {/* dizzy: three stars circle over the helmet, then fade */}
        <AnimatePresence>
          {stars && (
            <motion.g key="stars" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.45 }}>
              {ORBIT.map((o, i) => (
                <motion.g key={i} initial={{ x: o.x[0], y: o.y[0], scale: o.scale[0] }} animate={reduce ? { x: 62 + i * 38, y: i === 1 ? 6 : 16, scale: 0.9 } : { x: o.x, y: o.y, scale: o.scale }} transition={reduce ? still : { duration: 1.25, repeat: Infinity, ease: "linear" }}>
                  <path d={STAR} fill={url("star")} stroke="#c97a10" strokeWidth="1" strokeLinejoin="round" strokeOpacity="0.55" />
                  <circle cx="-2.6" cy="-3" r="1.8" fill="#fff" opacity="0.9" />
                </motion.g>
              ))}
            </motion.g>
          )}
        </AnimatePresence>
      </motion.g>

      {asleep && (
        <g fill="currentColor" fontFamily="var(--font-display)" fontWeight="700">
          {[0, 1, 2].map((i) => (
            <text key={i} className="zk-z" x={164 + i * 11} y={42 - i * 15} fontSize={14 + i * 5} style={{ animationDelay: `${i * 0.65}s` }}>
              z
            </text>
          ))}
        </g>
      )}
    </svg>
  );
}
