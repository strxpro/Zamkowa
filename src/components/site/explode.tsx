"use client";
/**
 * What a 3D dish picture does when it is tapped in the dish sheet (components/menu/dish-zoom.tsx).
 *
 * PizzaApart draws a pizza from its separate layers (pizzaLayers in lib/parts.ts). A tap leans the
 * pizza back and lifts every layer off the one below it, bottom-up, each over its own soft shadow
 * and with its name beside it; it holds, then the layers drop back top-down and the pizza settles.
 * DishHop is the answer of a dish that is one render and cannot be split: it is picked up, turned
 * a little and put back, and its shadow shrinks while it is in the air.
 *
 * Both move on springs, so a tap in mid-flight turns the motion around without a jump. One
 * requestAnimationFrame loop writes `transform` and `opacity` straight to the elements (React does
 * not render per frame); `will-change` is set only while something moves. The blurred shadows are
 * static pictures inside the elements that move: no filter is ever animated.
 */
import { useReducedMotion } from "motion/react";
import { getImageProps } from "next/image";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";
import { partSrc, type PizzaLayer } from "@/lib/parts";

/* ───────────────────────── geometry of the exploded view ───────────────────────── */

/** where the pizza lies in its square picture, as fractions of the side: the centre of the dough, its radius, how far toppings reach */
const CX = 0.498;
const CY = 0.503;
const R = 0.422;
const R_TOP = 0.31;
const ORIGIN = `${CX * 100}% ${CY * 100}%`;
/** how far the pizza leans back and turns (degrees), and the eye's distance in picture widths */
const TILT = 62;
const TURN = -10;
const DEPTH = 4.6;
/** what is near the eye looks this much bigger */
const NEAR = 1.07;
/** the furthest two layers come apart on screen, in picture widths */
const PITCH = 0.175;
/** how thick the dough looks from the side, in picture widths */
const THICK = 0.024;
/** px: names are left out when layers come closer than this; the gap between pizza and names; kept free at the screen edge and under the close button */
const MIN_PITCH = 15;
/** px: the height of a name's line of text (0.8rem × 1.15) */
const TAG_LINE = 14.72;
const LEAD = 12;
const EDGE = 12;
const CLEAR = 72;
/** ms: no tap counts while the sheet is still opening; the pizza comes apart by itself this long after it opened */
const OPENING = 450;
const AUTO = 950;
const SEEN = "zamkowa-apart";

const rad = (deg: number) => (deg * Math.PI) / 180;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** 0 → 1 while v goes from a to b, eased at both ends */
const ramp = (v: number, a: number, b: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const n2 = (v: number) => Math.round(v * 100) / 100;
const n4 = (v: number) => Math.round(v * 10000) / 10000;

/* ───────────────────────── springs ───────────────────────── */

type Spring = { x: number; v: number; to: number; k: number; c: number };
const spring = (): Spring => ({ x: 0, v: 0, to: 0, k: 200, c: 20 });
const aim = (s: Spring, to: number, k: number, c: number) => {
  s.to = to;
  s.k = k;
  s.c = c;
};
/** Moves a spring on by dt seconds (in steps of 4 ms). False once it lies still on its target. */
function advance(s: Spring, dt: number): boolean {
  for (let t = dt; t > 0; t -= 0.004) {
    const h = Math.min(0.004, t);
    s.v += (-s.k * (s.x - s.to) - s.c * s.v) * h;
    s.x += s.v * h;
  }
  if (Math.abs(s.x - s.to) > 0.0004 || Math.abs(s.v) > 0.004) return true;
  s.x = s.to;
  s.v = 0;
  return false;
}

/* ───────────────────────── the pizza that comes apart ───────────────────────── */

type Phase = "rest" | "out" | "hold" | "in";
type Shade = { el: HTMLElement; /** the layer that casts it */ of: number; /** the layer it falls on */ on: number };
type Dom = { box: HTMLElement; /** the shadow on the card and the edge of the dough: both lie under the bottom layer */ under: HTMLElement[]; edge: HTMLElement | null; layers: HTMLElement[]; shades: Shade[]; tags: HTMLElement[] };
/** the exploded pose, in px of the picture box: where the dough goes, how big, how far the layers part, where the names stand */
type Pose = { w: number; depth: number; scale: number; x: number; y: number; gap: number; tags: boolean; tagX: number; /** px of padding above and under a name: less when the layers are close */ pad: number };

/**
 * Fits the exploded pizza and the column of names into what is free on screen right now: side by
 * side across the width, and between the bottom of the picture and the space above it (never
 * under the close button). A short stack is centred on the picture.
 */
function fit(dom: Dom): Pose {
  const n = dom.layers.length;
  const w = dom.box.offsetWidth;
  const rect = dom.box.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const sin = Math.sin(rad(TILT));
  const cos = Math.cos(rad(TILT));
  const depth = DEPTH * w;
  const tagW = dom.tags.reduce((m, t) => Math.max(m, t.offsetWidth), 0);
  const room = Math.min(vw - 2 * EDGE, 640);
  const wide = 2 * R * w * NEAR;

  const lay = (tags: boolean, most: number) => {
    const scale = tags ? clamp((room - LEAD - tagW) / wide, 0.6, most) : most;
    const half = (wide * scale) / 2;
    const total = 2 * half + (tags ? LEAD + tagW : 0);
    const left = clamp(rect.left + w / 2 - total / 2, EDGE, Math.max(EDGE, vw - EDGE - total));
    // half the height of the dough and of the top layer as they lie on screen
    const low = half * cos;
    const high = low * (R_TOP / R);
    const floor = w - low - 0.05 * w;
    let ceil = high - clamp(rect.top - 16, 0, 0.3 * w);
    if (rect.top + ceil < CLEAR) ceil = Math.min(high, CLEAR - rect.top);
    const span = Math.max(0, Math.min(PITCH * w * (n - 1), floor - ceil));
    const dough = Math.min(floor, 0.5 * w + (span + high - low) / 2);
    // how high the top layer must float to land `span` above the dough on screen (the eye is `depth` away)
    const top = (span * depth) / (scale * sin * depth + span * cos);
    const gap = top / Math.max(1, n - 1);
    return { tags, scale, half, left, dough, gap, pitch: scale * gap * sin };
  };

  // a smaller pizza lies flatter on screen and leaves more height for the stack: try that before giving up the names
  let f = lay(tagW > 0, 0.84);
  for (let most = 0.78; f.tags && f.pitch < MIN_PITCH && most > 0.59; most -= 0.06) f = lay(true, most);
  if (f.tags && (f.pitch < MIN_PITCH || room - LEAD - tagW < wide * 0.6)) f = lay(false, 0.84);
  return { w, depth, scale: f.scale, gap: f.gap, tags: f.tags, x: f.left + f.half - (rect.left + CX * w), y: f.dough - CY * w, tagX: f.left + 2 * f.half + LEAD - rect.left, pad: clamp((f.pitch - TAG_LINE - 1) / 2, 1, 3.2) };
}

/**
 * The motion itself. One spring leans the pizza (0 flat … 1 leaning back in the exploded pose) and
 * one spring per gap opens it (0 closed … 1 open); a layer floats at the sum of the gaps below it,
 * so a gap that opens lifts everything above it. Gaps open bottom-up and close top-down, each a
 * beat after the other; turning around only re-aims the springs, which keeps position and speed.
 */
function createApart(dom: Dom, onPhase: (p: Phase) => void) {
  const n = dom.layers.length;
  const lean = spring();
  const gaps = dom.layers.map(spring); // gaps[i] is under layer i (gaps[0] is not used)
  const zs = dom.layers.map(() => 0);
  const moved = [...dom.under, ...dom.layers, ...dom.shades.map((s) => s.el), ...dom.tags];
  let phase: Phase = "rest";
  let pose: Pose | null = null;
  let plan: { at: number; run: () => void }[] = [];
  let clock = 0;
  let last = 0;
  let raf = 0;
  let timer = 0;
  let hold = 0;

  const set = (p: Phase) => {
    if (p === phase) return;
    phase = p;
    onPhase(p);
  };

  const arm = (still: boolean) => {
    pose = fit(dom);
    for (const el of dom.tags) el.style.paddingBlock = `${n2(pose.pad)}px`;
    if (!still) for (const el of moved) el.style.willChange = "transform, opacity";
  };
  const disarm = () => {
    pose = null;
    for (const el of moved) {
      el.style.willChange = "";
      el.style.transform = "";
      el.style.opacity = "";
    }
    for (const el of dom.tags) el.style.paddingBlock = "";
  };

  const draw = () => {
    if (!pose) return;
    const p = pose;
    const e = lean.x;
    const sin = Math.sin(rad(TILT * e));
    const cos = Math.cos(rad(TILT * e));
    const s = 1 + (p.scale - 1) * e;
    const y = p.y * e;
    const head = `translate3d(${n2(p.x * e)}px,${n2(y)}px,0) scale(${n4(s)}) perspective(${n2(p.depth)}px) rotateX(${n2(TILT * e)}deg) rotateZ(${n2(TURN * e)}deg)`;
    for (let i = 0; i < n; i++) {
      zs[i] = i ? zs[i - 1] + p.gap * gaps[i].x : 0;
      dom.layers[i].style.transform = `${head} translateZ(${n2(zs[i])}px)`;
    }
    // seen from the side the dough has an edge: a darker copy of it, a little lower, shows under its near rim
    for (const el of dom.under) el.style.transform = `${head} translateZ(${n2(-THICK * p.w * e)}px)`;
    if (dom.edge) dom.edge.style.opacity = String(n4(ramp(e, 0, 0.2)));
    // a shadow lies on the layer below: it shows as soon as there is air, drifts away from the light (upper left), grows and pales with the height
    for (const sh of dom.shades) {
      const h = Math.max(0, zs[sh.of] - zs[sh.on]);
      const far = h / p.w;
      sh.el.style.transform = `${head} translateZ(${n2(zs[sh.on])}px) translate(${n2(h * 0.2)}px,${n2(h * 0.16)}px) scale(${n4(1 + 0.05 * Math.min(1, far * 3))})`;
      sh.el.style.opacity = String(n4(ramp(h, 0, 0.03 * p.w) / (1 + 2.2 * far)));
    }
    // a name stands at the height its layer has on screen and comes in when the layer has come free
    // (names that do not fit stay where they are, unseen: moved out they would widen the page)
    const px = window.devicePixelRatio || 1;
    for (let i = 0; p.tags && i < dom.tags.length; i++) {
      const a = ramp(gaps[Math.min(n - 1, Math.max(1, i))].x, 0.45, 0.9) * ramp(e, 0.5, 0.9);
      const ty = CY * p.w + y - (s * zs[i] * sin * p.depth) / (p.depth - zs[i] * cos);
      dom.tags[i].style.transform = `translate3d(${Math.round((p.tagX + (1 - a) * 12) * px) / px}px,${Math.round(ty * px) / px}px,0) translateY(-50%)`;
      dom.tags[i].style.opacity = String(n4(a));
    }
  };

  const frame = (now: number) => {
    const dt = clamp((now - last) / 1000, 0, 0.034); // a long frame slows the motion down instead of jumping
    last = now;
    clock += dt * 1000;
    while (plan.length && plan[0].at <= clock) plan.shift()?.run();
    let moving = advance(lean, dt);
    for (let i = 1; i < n; i++) moving = advance(gaps[i], dt) || moving;
    draw();
    if (moving || plan.length) {
      raf = requestAnimationFrame(frame);
      return;
    }
    raf = 0;
    if (phase === "out") {
      set("hold");
      if (hold > 0) timer = window.setTimeout(close, hold);
    } else if (phase === "in") {
      disarm();
      set("rest");
    }
  };
  const run = () => {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  /** pull the pizza apart; it goes back by itself after `holdMs` (0: it stays apart) */
  function open(holdMs: number) {
    window.clearTimeout(timer);
    hold = holdMs;
    // from rest the layers first get their own compositor layers; the motion starts two frames later
    const t0 = clock + (phase === "rest" ? 34 : 0);
    if (phase === "rest") arm(false);
    set("out");
    plan = [{ at: t0, run: () => aim(lean, 1, 150, 21) }];
    const beat = Math.min(85, 440 / Math.max(1, n - 2));
    let j = 0;
    for (let i = 1; i < n; i++) {
      const g = gaps[i];
      if (g.to !== 1) plan.push({ at: t0 + j++ * beat, run: () => aim(g, 1, 190, 19) });
    }
    run();
  }

  /** drop the layers back, the top one first; the pizza straightens up as the last one lands */
  function close() {
    window.clearTimeout(timer);
    if (phase === "rest" || phase === "in") return;
    set("in");
    plan = [];
    const beat = Math.min(70, 360 / Math.max(1, n - 2));
    let at = clock;
    let j = 0;
    for (let i = n - 1; i >= 1; i--) {
      const g = gaps[i];
      if (g.to === 0) continue;
      at = clock + j++ * beat;
      plan.push({ at, run: () => aim(g, 0, 250, 22) });
    }
    plan.push({ at: at + 70, run: () => aim(lean, 0, 170, 21) });
    run();
  }

  return {
    phase: () => phase,
    open,
    close,
    /** a tap: apart ↔ together, from wherever the motion is */
    toggle: (holdMs: number) => (phase === "rest" || phase === "in" ? open(holdMs) : close()),
    /** no motion (reduced motion): the exploded pose or the whole pizza at once */
    jump(apart: boolean) {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      raf = 0;
      plan = [];
      for (const s of [lean, ...gaps]) {
        s.x = s.to = apart ? 1 : 0;
        s.v = 0;
      }
      if (apart) {
        arm(true);
        draw();
      } else disarm();
      set(apart ? "hold" : "rest");
    },
    /** freeze where it is (the sheet is closing) */
    stop() {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      raf = 0;
      plan = [];
    },
  };
}

/** how long the pizza stays apart: longer when there are more names to read, shorter when nobody asked */
const holdFor = (n: number, auto: boolean) => (auto ? 1000 + 130 * n : 1500 + 260 * n);

const part = (file: string, sizes: string) => getImageProps({ src: partSrc(file), alt: "", width: 900, height: 900, sizes }).props;
const FILL = "absolute inset-0 h-full w-full object-contain";

/**
 * A pizza in the dish sheet, drawn from its separate layers (dough, sauce, cheese, toppings) so
 * that a tap can take it apart. Fills its parent, which must be positioned and square.
 */
export function PizzaApart({ layers, sizes, frozen = false, onReady }: { layers: PizzaLayer[]; sizes: string; /** the sheet is closing: stop where it is */ frozen?: boolean; /** all pictures are decoded */ onReady?: () => void }) {
  const { d } = useI18n();
  const a = d.menu.apart;
  const reduce = useReducedMotion() ?? false;
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLButtonElement>(null);
  const engine = useRef<ReturnType<typeof createApart> | null>(null);
  const born = useRef(0);
  const touched = useRef(false);
  const ready = useRef(onReady);
  ready.current = onReady;
  const [phase, setPhase] = useState<Phase>("rest");
  const [loaded, setLoaded] = useState(false);
  const [hint, setHint] = useState(false);

  const names = useMemo(() => {
    const sauces: Record<string, string> = a.sauces;
    const toppings: Record<string, string> = a.toppings;
    return layers.map((l) => (l.kind === "dough" ? a.dough : l.kind === "cheese" ? a.cheese : l.kind === "base" ? a.base : ((l.kind === "sauce" ? sauces : toppings)[l.key ?? ""] ?? "")));
  }, [layers, a]);
  const firstTop = layers.findIndex((l) => l.kind === "topping");

  useEffect(() => {
    const el = root.current;
    const btn = box.current;
    if (!el || !btn) return;
    born.current = performance.now();
    const all = (sel: string) => Array.from(el.querySelectorAll<HTMLElement>(sel));
    const e = createApart({ box: btn, under: all("[data-under]"), edge: el.querySelector<HTMLElement>("[data-edge]"), layers: all("[data-layer]"), shades: all("[data-shade]").map((s) => ({ el: s, of: Number(s.dataset.of), on: Number(s.dataset.on) })), tags: all("[data-tag]") }, setPhase);
    engine.current = e;
    let live = true;
    void Promise.all(Array.from(el.querySelectorAll("img")).map((im) => im.decode().catch(() => undefined))).then(() => {
      if (!live) return;
      setLoaded(true);
      ready.current?.();
    });
    try {
      setHint(localStorage.getItem(SEEN) !== "1");
    } catch {
      setHint(true); // storage is closed (private mode): the hint simply shows every time
    }
    return () => {
      live = false;
      e.stop();
      engine.current = null;
    };
  }, [layers]);

  // once by itself, shortly after the sheet has opened, so that the guest finds out
  useEffect(() => {
    if (!loaded || reduce || frozen) return;
    const id = window.setTimeout(() => !touched.current && engine.current?.open(holdFor(layers.length, true)), Math.max(350, AUTO - (performance.now() - born.current)));
    return () => window.clearTimeout(id);
  }, [loaded, reduce, frozen, layers.length]);

  useEffect(() => {
    if (frozen) engine.current?.stop();
  }, [frozen]);

  const tap = () => {
    const e = engine.current;
    const el = root.current;
    if (!e || !el || !loaded || frozen || performance.now() - born.current < OPENING) return;
    touched.current = true;
    if (hint) {
      setHint(false);
      try {
        localStorage.setItem(SEEN, "1");
      } catch {
        // storage is closed: nothing to remember
      }
    }
    if (!reduce) return e.toggle(holdFor(layers.length, false));
    // reduced motion: nothing flies, the two pictures change places in a short fade
    el.style.opacity = "0";
    window.setTimeout(() => {
      engine.current?.jump(engine.current.phase() === "rest");
      el.style.opacity = "";
    }, 160);
  };

  return (
    <div ref={root} className={`absolute inset-0 transition-opacity duration-150 ${frozen && phase !== "rest" ? "opacity-0" : ""}`}>
      <button ref={box} type="button" onClick={tap} aria-label={a.label} aria-pressed={phase === "out" || phase === "hold"} className="absolute inset-0 block cursor-pointer touch-manipulation select-none rounded-full outline-offset-4 [-webkit-tap-highlight-color:transparent]">
        {layers.map((l, i) => {
          const img = part(l.file, sizes);
          const ground = l.kind === "dough" || l.kind === "base";
          return (
            <Fragment key={l.file}>
              {/* what this layer throws on the one below it; all toppings share one shadow, on the cheese */}
              {!ground && l.kind !== "topping" && (
                <span data-shade data-of={i} data-on={i - 1} className="absolute inset-0 opacity-0" style={{ transformOrigin: ORIGIN }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.src} srcSet={img.srcSet} sizes={img.sizes} alt="" decoding="async" draggable={false} className={`${FILL} opacity-45 blur-[5px] brightness-[0.22] saturate-[1.2]`} />
                </span>
              )}
              {i === firstTop && i > 0 && (
                <span data-shade data-of={i} data-on={i - 1} className="absolute inset-0 opacity-0" style={{ transformOrigin: ORIGIN }}>
                  <span className="absolute inset-0 opacity-35 blur-[4px] brightness-[0.22] saturate-[1.2]">
                    {layers.slice(i).map((t) => {
                      const top = part(t.file, sizes);
                      // eslint-disable-next-line @next/next/no-img-element
                      return <img key={t.file} src={top.src} srcSet={top.srcSet} sizes={top.sizes} alt="" decoding="async" draggable={false} className={FILL} />;
                    })}
                  </span>
                </span>
              )}
              {/* under the dough: the pizza's shadow on the card, and its edge (seen only while it leans) */}
              {ground && (
                <>
                  <span data-under className="absolute inset-0" style={{ transformOrigin: ORIGIN }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.src} srcSet={img.srcSet} sizes={img.sizes} alt="" decoding="async" draggable={false} className={`${FILL} translate-x-[10px] translate-y-[22px] opacity-50 blur-[10px] brightness-0`} />
                  </span>
                  <span data-under data-edge className="absolute inset-0 opacity-0" style={{ transformOrigin: ORIGIN }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.src} srcSet={img.srcSet} sizes={img.sizes} alt="" decoding="async" draggable={false} className={`${FILL} brightness-[0.62] saturate-[1.2]`} />
                  </span>
                </>
              )}
              <span data-layer className="absolute inset-0" style={{ transformOrigin: ORIGIN }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.src} srcSet={img.srcSet} sizes={img.sizes} alt="" loading="eager" decoding="async" draggable={false} className={FILL} />
              </span>
            </Fragment>
          );
        })}
      </button>
      <span aria-hidden className="pointer-events-none absolute inset-0">
        {names.map((name, i) => (
          <span key={layers[i].file} data-tag className={`absolute left-0 top-0 whitespace-nowrap rounded-full bg-ink px-2.5 py-[0.2rem] text-[0.8rem] font-semibold leading-[1.15] text-paper opacity-0 ${name ? "" : "hidden"}`}>
            {name}
          </span>
        ))}
        <span className={`chip absolute bottom-[3%] right-[1%] !bg-ink !text-paper transition-opacity duration-300 ${hint && loaded && phase === "rest" && !frozen ? "" : "opacity-0"}`}>
          <Icon name="layers" size={15} />
          {a.hint}
        </span>
      </span>
    </div>
  );
}

/* ───────────────────────── a dish that is one picture ───────────────────────── */

/**
 * A 3D render in the dish sheet. A tap picks it up: it rises, turns and tips a little (to the other
 * side each time), then drops back and settles; its shadow stays on the card, shrinks and pales
 * while the dish is in the air. Purely for the hand: it says nothing, so it is hidden from screen readers.
 */
export function DishHop({ src, sizes, frozen = false, onReady, onFail }: { src: string; sizes: string; frozen?: boolean; onReady?: () => void; /** the picture did not load */ onFail?: () => void }) {
  const reduce = useReducedMotion() ?? false;
  const pic = useRef<HTMLSpanElement>(null);
  const shade = useRef<HTMLSpanElement>(null);
  const born = useRef(0);
  const m = useRef({ s: spring(), raf: 0, last: 0, timer: 0, side: 1 });
  const ready = useRef(onReady);
  ready.current = onReady;
  const fail = useRef(onFail);
  fail.current = onFail;
  const local = src.startsWith("/media/") || src.startsWith("/uploads/");
  const img = local ? getImageProps({ src, alt: "", width: 900, height: 900, sizes }).props : { src, srcSet: undefined, sizes: undefined };

  useEffect(() => {
    const st = m.current;
    born.current = performance.now();
    let live = true;
    pic.current
      ?.querySelector("img")
      ?.decode()
      .then(
        () => live && ready.current?.(),
        () => live && fail.current?.(),
      );
    return () => {
      live = false;
      cancelAnimationFrame(st.raf);
      window.clearTimeout(st.timer);
    };
  }, [src]);

  const frame = (now: number) => {
    const st = m.current;
    const a = pic.current;
    const b = shade.current;
    if (!a || !b) return;
    const moving = advance(st.s, clamp((now - st.last) / 1000, 0, 0.034));
    st.last = now;
    if (!moving && st.s.to === 0) {
      st.raf = 0;
      for (const el of [a, b]) {
        el.style.willChange = "";
        el.style.transform = "";
        el.style.opacity = "";
      }
      return;
    }
    const w = a.offsetWidth;
    const p = st.s.x;
    const up = Math.max(0, p);
    a.style.transform = `translate3d(0,${n2(-0.085 * w * p)}px,0) perspective(${4 * w}px) rotateY(${n2(st.side * 15 * p)}deg) rotate(${n2(st.side * -3.5 * p)}deg) scale(${n4(1 + 0.05 * p)})`;
    b.style.transform = `translate3d(${n2(6 * up)}px,${n2(10 * up)}px,0) scale(${n4(1 - 0.16 * up)})`;
    b.style.opacity = String(n4(1 - 0.6 * up));
    st.raf = requestAnimationFrame(frame);
  };

  const hop = () => {
    const st = m.current;
    if (reduce || frozen || !pic.current || !shade.current || performance.now() - born.current < OPENING) return;
    window.clearTimeout(st.timer);
    if (st.s.x < 0.2) st.side = -st.side;
    aim(st.s, 1, 520, 30);
    st.timer = window.setTimeout(() => aim(st.s, 0, 330, 21), 230);
    if (st.raf) return;
    pic.current.style.willChange = "transform";
    shade.current.style.willChange = "transform, opacity";
    st.last = performance.now();
    st.raf = requestAnimationFrame(frame);
  };

  return (
    <div aria-hidden onClick={hop} className="absolute inset-0 touch-manipulation select-none [-webkit-tap-highlight-color:transparent]">
      <span ref={shade} className="absolute inset-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={img.src} srcSet={img.srcSet} sizes={img.sizes} alt="" decoding="async" draggable={false} className={`${FILL} translate-x-[10px] translate-y-[22px] opacity-50 blur-[10px] brightness-0`} />
      </span>
      <span ref={pic} className="absolute inset-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={img.src} srcSet={img.srcSet} sizes={img.sizes} alt="" loading="eager" decoding="async" draggable={false} className={FILL} />
      </span>
    </div>
  );
}
