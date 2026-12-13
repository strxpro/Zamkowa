"use client";
/**
 * What a 3D dish picture does when it is tapped in the dish sheet (components/menu/dish-zoom.tsx).
 *
 * PizzaApart draws a pizza from its separate layers (pizzaLayers in lib/parts.ts): a tap leans it back
 * and lifts every layer off the one below it. DishApart does the same for any other dish that was
 * rendered in parts (dishLayers): it rests as its one whole picture, changes to its parts as they leave
 * and sends them straight up, one level above the other. Either way every part gets its name beside it.
 * DishHop is the answer of a dish that is one render and cannot be split: it is picked up, turned a
 * little and put back, and its shadow shrinks while it is in the air.
 *
 * Coming apart is cut like a speed-ramped shot (createShow): the dish is pressed down for a moment,
 * bursts (the parts leave in a quick ripple, bottom first, and are most of the way out within a few
 * frames), then time nearly stands still while the names come in (the parts go on drifting out), and
 * at the end the parts fall back, bottom first, each landing presses the dish and the last one makes
 * it hop once. Everything is a spring or a fall with a position and a speed, so a tap at any moment
 * turns the motion around without a jump. One requestAnimationFrame loop writes `transform` and
 * `opacity` straight to the elements (React does not render per frame); `will-change` is set only
 * while something moves. The blurred shadows are static pictures inside the elements that move: no
 * filter is ever animated. On a weak device (html[data-lite]) the slow drift is left out: the parts
 * stop where they are and the loop sleeps until they fall.
 */
import { useReducedMotion } from "motion/react";
import { getImageProps } from "next/image";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";
import { partSrc, type DishParts, type PizzaLayer } from "@/lib/parts";
import { render } from "@/lib/photos";

/* ───────────────────────── geometry of the exploded pizza ───────────────────────── */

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
/** any other dish: all its levels together rise about RISE, so two levels part by RISE / levels, but never by less than STEP or more than STEP_MOST (in widths of the dish's picture as it is drawn then): the seven slabs of a burger stay close, fries get well out of their cone */
const RISE = 0.8;
const STEP = 0.14;
const STEP_MOST = 0.44;
/** how small such a dish may get to make room for its parts and their names, and how big it stays at most */
const LEAST = 0.56;
const MOST = 0.84;
/** px: names are left out when layers come closer than this (names of parts that float at one height are pushed NAME_PITCH apart instead); the gap between dish and names; kept free at the screen edge and under the close button */
const MIN_PITCH = 15;
const NAME_PITCH = 18;
/** a name may stand this far above its part (in picture widths) when the names below push it up: further than that and the names are left out */
const FAR = 0.16;
/** px: the height of a name's line of text (0.8125rem × 1.15); the least width a name is broken into lines for */
const TAG_LINE = 14.95;
const TAG_LEAST = 88;
const LEAD = 12;
const EDGE = 12;
const CLEAR = 72;
/** px: how close to the top of the screen a part of a dish may fly; what the close button takes of the right edge up there */
const HEAD = 20;
const BUTTON = 68;
/** ms: no tap counts while the sheet is still opening; the dish comes apart by itself this long after it opened */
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

/* ───────────────────────── springs and falls ───────────────────────── */

/** One moving value: a spring towards `to`; while `fall` it drops to 0 under gravity instead; `drift` moves the target on towards 1 (per second). */
type Spring = { x: number; v: number; to: number; k: number; c: number; fall: boolean; drift: number };
const spring = (): Spring => ({ x: 0, v: 0, to: 0, k: 200, c: 20, fall: false, drift: 0 });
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

/* ───────────────────────── the shot: press, burst, slow motion, fall, hop ───────────────────────── */

/** how deep the dish is pressed before it bursts (a part of its height), and for how long (ms) */
const PRESS = 0.065;
const PRESS_MS = 120;
/** how much of the way the burst covers; the rest is the slow motion */
const BURST = 0.82;
const POSE = 0.9;
/** the spring of the burst: nine tenths of the way in about 130 ms, no overshoot */
const BURST_K = 1000;
const BURST_C = 58;
/** gravity for a gap that closes (gaps per s²): from fully open to shut in about 140 ms; a part still on its way up is stopped this many times harder */
const FALL = 100;
const BRAKE = 4;
/** the upward speed of the hop after the last landing, in picture widths per second: about a twentieth of the picture high, back down in a fifth of a second */
const HOP = 1.5;
/** ms: the whole picture and the parts change places */
const SWAP = 100;
/** a name comes in while its part covers this stretch of its way: the end of the burst, so it is there when time slows down */
const NAMED = [0.58, 0.84];

type Phase = "rest" | "out" | "hold" | "in";
/** What a rig draws from, every frame. */
type Shot = {
  /** 0 together … 1 in the pose the dish takes while it is apart */
  e: number;
  /** how far each level has come away from the one below, 0 … 1 (gaps[0] is not used) */
  gaps: number[];
  /** + pressed down, − stretched (a part of the dish's height) */
  press: number;
  /** the whole dish off the table, in picture widths: 0 or less */
  hop: number;
  /** 1 the dish as one picture … 0 its parts (only a dish that rests as one picture uses it) */
  mix: number;
};
/** The picture that is moved: `levels` things on top of each other, measured and prepared in arm(), put back in disarm(). */
type Rig = { levels: number; arm: (still: boolean) => void; disarm: () => void; draw: (s: Shot) => void };

/**
 * The motion itself. One spring takes the dish into its exploded pose (0 … 1) and one value per gap
 * opens it (0 closed … 1 open); a level floats at the sum of the gaps below it, so a gap that opens
 * lifts everything above it. Out: the gaps are thrown open by a stiff spring, a beat apart, bottom
 * first, up to BURST, and from there the target creeps on to 1 for as long as the dish stays apart.
 * In: the gaps fall shut under gravity, bottom first, so the parts land one on the other. Turning
 * around only swaps spring for fall or back, which keeps position and speed.
 */
function createShow(rig: Rig, onPhase: (p: Phase) => void) {
  const n = rig.levels;
  const pose = spring();
  const press = spring();
  const hop = spring();
  aim(hop, 0, 300, 14);
  const gaps = Array.from({ length: n }, spring); // gaps[i] is under level i (gaps[0] is not used)
  const shot: Shot = { e: 0, gaps: gaps.map(() => 0), press: 0, hop: 0, mix: 1 };
  let mixTo = 1;
  let phase: Phase = "rest";
  let plan: { at: number; run: () => void }[] = [];
  let clock = 0;
  let last = 0;
  let raf = 0;
  let timer = 0;
  let hold = 0;
  /** gaps that still have to land, and the hardest landing of this fall */
  let falling = 0;
  let hit = 0;

  const lite = () => document.documentElement.hasAttribute("data-lite");
  const set = (p: Phase) => {
    if (p === phase) return;
    phase = p;
    onPhase(p);
  };
  const sync = () => {
    shot.e = pose.x;
    // what the hop overshoots below the table presses the dish instead
    shot.press = clamp(press.x + 2.5 * Math.max(0, hop.x), -0.08, 0.14);
    shot.hop = Math.min(0, hop.x);
    for (let i = 1; i < n; i++) shot.gaps[i] = Math.max(0, gaps[i].x);
  };

  /** throw a value out to `first` and let it creep on to 1 while the dish stays apart */
  const burst = (s: Spring, first: number) => {
    const slow = !lite() && hold > 0;
    s.fall = false;
    aim(s, slow ? Math.max(first, Math.min(1, s.x)) : 1, BURST_K, BURST_C);
    s.drift = slow ? (1 - s.to) / (hold / 1000) : 0;
  };
  /** a part has landed with speed v (gaps per second) */
  const land = (v: number) => {
    if (phase !== "in") return; // it came down while the dish was already being sent out again
    hit = Math.max(hit, v);
    press.v += Math.min(0.9, 0.06 * v);
    if (--falling > 0) return;
    // the last one is down: the dish is whole again, gives under the weight and hops once
    if (hit > 4) {
      press.v += 1.5;
      hop.v = -HOP;
    }
    mixTo = 1;
  };
  /** one value on by dt: falling, or a spring whose target may creep. False once it is still. */
  const step = (s: Spring, dt: number): boolean => {
    if (!s.fall) {
      if (s.drift > 0) {
        s.to = Math.min(1, s.to + s.drift * dt);
        if (s.to >= 1) s.drift = 0;
      }
      return advance(s, dt) || s.drift > 0;
    }
    for (let t = dt; t > 0; t -= 0.004) {
      const h = Math.min(0.004, t);
      s.v -= (s.v > 0 ? BRAKE * FALL : FALL) * h;
      s.x += s.v * h;
      if (s.x > 0) continue;
      const v = -s.v;
      s.x = s.v = s.to = 0;
      s.fall = false;
      land(v);
      return false;
    }
    return true;
  };

  const frame = (now: number) => {
    const dt = clamp((now - last) / 1000, 0, 0.034); // a long frame slows the motion down instead of jumping
    last = now;
    clock += dt * 1000;
    while (plan.length && plan[0].at <= clock) plan.shift()?.run();
    let moving = step(pose, dt);
    for (let i = 1; i < n; i++) moving = step(gaps[i], dt) || moving;
    moving = advance(press, dt) || moving;
    moving = advance(hop, dt) || moving;
    if (shot.mix !== mixTo) {
      const d = (dt * 1000) / SWAP;
      shot.mix = mixTo > shot.mix ? Math.min(mixTo, shot.mix + d) : Math.max(mixTo, shot.mix - d);
      moving = true;
    }
    sync();
    rig.draw(shot);
    if (moving || plan.length) {
      raf = requestAnimationFrame(frame);
      return;
    }
    raf = 0;
    if (phase === "out") {
      // the slow motion has run out (or, without it, the parts have stopped): they fall after the hold
      set("hold");
      if (hold > 0) timer = window.setTimeout(close, lite() ? hold : 60);
    } else if (phase === "in") {
      rig.disarm();
      set("rest");
    }
  };
  const run = () => {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  /** take the dish apart; it goes back by itself after `holdMs` (0: it stays apart) */
  function open(holdMs: number) {
    window.clearTimeout(timer);
    hold = holdMs;
    const fresh = phase === "rest";
    if (fresh) rig.arm(false);
    set("out");
    falling = 0;
    // from rest the parts first get their own compositor layers (two frames), then the dish is pressed down, then it bursts;
    // caught on its way back it bursts at once (or as soon as the one picture has given way to the parts again)
    const t0 = clock + (fresh ? 34 : 0);
    const go = t0 + (fresh ? PRESS_MS : Math.round(0.7 * SWAP * shot.mix));
    plan = [];
    plan.push({
      at: t0,
      run: () => {
        mixTo = 0;
        if (fresh) aim(press, PRESS, 1100, 50);
      },
    });
    plan.push({
      at: go,
      run: () => {
        aim(press, 0, 480, 17); // let go: it springs back past its height before it settles
        burst(pose, POSE);
      },
    });
    // what is still in the air turns around at once; what lies leaves in a ripple, bottom first
    const beat = Math.min(26, 150 / Math.max(1, n - 2));
    let lying = 0;
    for (let i = 1; i < n; i++) plan.push({ at: gaps[i].fall || gaps[i].x > 0.002 ? go : go + lying++ * beat, run: () => burst(gaps[i], BURST) });
    plan.sort((a, b) => a.at - b.at);
    run();
  }

  /** let the parts fall back, the lowest gap first; the dish takes its place again while they land */
  function close() {
    window.clearTimeout(timer);
    if (phase === "rest" || phase === "in") return;
    set("in");
    plan = [];
    hit = 0;
    aim(press, 0, 480, 22);
    pose.drift = 0;
    const up = gaps.filter((g, i) => i > 0 && (g.x > 0.002 || g.to > 0));
    falling = up.length;
    const beat = Math.min(40, 170 / Math.max(1, up.length - 1));
    up.forEach((g, j) => {
      g.drift = 0;
      plan.push({ at: clock + j * beat, run: () => (g.fall = true) });
    });
    plan.push({ at: clock + 0.5 * beat * Math.max(0, up.length - 1), run: () => aim(pose, 0, 330, 32) });
    plan.sort((a, b) => a.at - b.at);
    if (!up.length) mixTo = 1; // it had not left yet
    run();
  }

  return {
    phase: () => phase,
    open,
    close,
    /** a tap: apart ↔ together, from wherever the motion is */
    toggle: (holdMs: number) => (phase === "rest" || phase === "in" ? open(holdMs) : close()),
    /** no motion (reduced motion): the exploded pose or the whole dish at once */
    jump(apart: boolean) {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      raf = 0;
      plan = [];
      falling = 0;
      for (const s of [pose, press, hop, ...gaps]) {
        s.x = s.to = apart && s !== press && s !== hop ? 1 : 0;
        s.v = 0;
        s.fall = false;
        s.drift = 0;
      }
      shot.mix = mixTo = apart ? 0 : 1;
      if (apart) {
        rig.arm(true);
        sync();
        rig.draw(shot);
      } else rig.disarm();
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

/* ───────────────────────── the pizza: leaning back, layer over layer ───────────────────────── */

type Shade = { el: HTMLElement; /** the layer that casts it */ of: number; /** the layer it falls on */ on: number };
type PizzaDom = { box: HTMLElement; /** the shadow on the card and the edge of the dough: both lie under the bottom layer */ under: HTMLElement[]; edge: HTMLElement | null; layers: HTMLElement[]; shades: Shade[]; tags: HTMLElement[] };
/** the exploded pose, in px of the picture box: where the dough goes, how big, how far the layers part, where the names stand */
type Pose = { w: number; depth: number; scale: number; x: number; y: number; gap: number; tags: boolean; tagX: number; /** px of padding above and under a name: less when the layers are close */ pad: number; /** px: the distance a name keeps from the one below while the layers are still closer than that */ room: number };

/**
 * Fits the exploded pizza and the column of names into what is free on screen right now: side by
 * side across the width, and between the bottom of the picture and the space above it (never
 * under the close button). A short stack is centred on the picture.
 */
function fit(dom: PizzaDom): Pose {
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
  const pad = clamp((f.pitch - TAG_LINE - 1) / 2, 1, 3.2);
  return { w, depth, scale: f.scale, gap: f.gap, tags: f.tags, x: f.left + f.half - (rect.left + CX * w), y: f.dough - CY * w, tagX: f.left + 2 * f.half + LEAD - rect.left, pad, room: Math.min(f.pitch, TAG_LINE + 2 * pad + 1) };
}

function pizzaRig(dom: PizzaDom): Rig {
  const n = dom.layers.length;
  const zs = dom.layers.map(() => 0);
  const moved = [...dom.under, ...dom.layers, ...dom.shades.map((s) => s.el), ...dom.tags];
  /** a layer without a name has a tag that is not drawn */
  const named = dom.tags.map((t) => t.offsetWidth > 0);
  let pose: Pose | null = null;
  return {
    levels: n,
    arm(still) {
      pose = fit(dom);
      for (const el of dom.tags) el.style.paddingBlock = `${n2(pose.pad)}px`;
      if (!still) for (const el of moved) el.style.willChange = "transform, opacity";
    },
    disarm() {
      pose = null;
      for (const el of moved) {
        el.style.willChange = "";
        el.style.transform = "";
        el.style.opacity = "";
      }
      for (const el of dom.tags) el.style.paddingBlock = "";
    },
    draw(shot) {
      if (!pose) return;
      const p = pose;
      const e = shot.e;
      const sin = Math.sin(rad(TILT * e));
      const cos = Math.cos(rad(TILT * e));
      // seen from above a pizza that is pressed down looks smaller, one that hops comes towards the eye
      const s = (1 + (p.scale - 1) * e) * (1 - 0.5 * shot.press - 0.9 * shot.hop);
      const y = p.y * e + 0.35 * shot.hop * p.w;
      const head = `translate3d(${n2(p.x * e)}px,${n2(y)}px,0) scale(${n4(s)}) perspective(${n2(p.depth)}px) rotateX(${n2(TILT * e)}deg) rotateZ(${n2(TURN * e)}deg)`;
      for (let i = 0; i < n; i++) {
        zs[i] = i ? zs[i - 1] + p.gap * shot.gaps[i] : 0;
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
      // a name stands at the height its layer has on screen and comes in when the layer has come free;
      // while the layers are still closer than a line of text (the slow motion starts before they are
      // all the way out) it keeps its distance from the name below instead
      // (names that do not fit stay where they are, unseen: moved out they would widen the page)
      const px = window.devicePixelRatio || 1;
      let floor = Infinity;
      for (let i = 0; p.tags && i < dom.tags.length; i++) {
        const a = ramp(shot.gaps[Math.min(n - 1, Math.max(1, i))], NAMED[0], NAMED[1]) * ramp(e, 0.5, 0.85);
        const ty = Math.min(floor, CY * p.w + y - (s * zs[i] * sin * p.depth) / (p.depth - zs[i] * cos));
        if (named[i]) floor = ty - p.room * a;
        dom.tags[i].style.transform = `translate3d(${Math.round((p.tagX + (1 - a) * 12) * px) / px}px,${Math.round(ty * px) / px}px,0) translateY(-50%)`;
        dom.tags[i].style.opacity = String(n4(a));
      }
    },
  };
}

/* ───────────────────────── any other dish: straight up, level over level ───────────────────────── */

type StackDom = { box: HTMLElement; /** the shadow on the card */ under: HTMLElement | null; /** the shadow on the table, alone */ ground: HTMLElement; /** the dish as one picture */ whole: HTMLElement; /** what holds the parts: unseen while the whole picture is all there is */ stack: HTMLElement; layers: HTMLElement[]; tags: HTMLElement[] };
/** the exploded pose, in px of the picture box: how big the dish is, how far it moves aside and down, how far two levels part, where the names stand */
type StackPose = { w: number; scale: number; x: number; sink: number; gap: number; tags: boolean; tagX: number; pad: number; /** px, per name: the distance the name above it keeps from it, when their parts float closer than that */ rooms: number[] };

/** How the names are set: the widest of them, the height of each one's text, the width of each one that was broken into lines (null: one line), the width each takes on one line. */
type Names = { w: number; hs: number[]; ws: (number | null)[]; full: number[] };

/** Sets the names as `ws` says and measures them (the text alone, without the padding above and under it). `full` is known when they were measured on one line before. */
function setNames(tags: HTMLElement[], ws: (number | null)[], full?: number[]): Names {
  tags.forEach((el, k) => {
    const w = ws[k] ?? null;
    el.style.whiteSpace = w === null ? "" : "normal";
    el.style.width = w === null ? "" : `${w}px`;
    el.style.borderRadius = w === null ? "" : "0.8rem";
    el.style.paddingBlock = "0px";
  });
  const out: Names = { w: 0, hs: [], ws, full: full ?? [] };
  for (const el of tags) {
    out.w = Math.max(out.w, el.offsetWidth);
    out.hs.push(el.offsetHeight);
    if (!full) out.full.push(el.offsetWidth);
  }
  for (const el of tags) el.style.paddingBlock = "";
  return out;
}

/**
 * The names for `most` px of width: each on one line when that fits; otherwise the long ones go onto
 * two lines (three at most), each as narrow as its lines allow, so a long name ("salsa di yogurt e
 * mirtilli rossi") still stands beside a small dish on a narrow phone. A name that cannot be made to
 * fit stays as wide as it is: the caller then leaves the names out.
 */
function fitNames(tags: HTMLElement[], most: number): Names {
  const none = tags.map(() => null);
  const flat = setNames(tags, none);
  if (flat.w <= most || most < TAG_LEAST) return flat;
  const natural = flat.full;
  const ws: (number | null)[] = [...none];
  tags.forEach((el, k) => {
    if (natural[k] <= most) return;
    el.style.whiteSpace = "normal";
    el.style.paddingBlock = "0px";
    for (const lines of [2, 3]) {
      // from an even split of the text upwards, until it takes no more than that many lines
      for (let w = Math.max(TAG_LEAST, Math.ceil(natural[k] / lines) + 6); w <= most; w += 6) {
        el.style.width = `${w}px`;
        if (el.offsetHeight <= lines * TAG_LINE + 1 && el.scrollWidth <= el.clientWidth) {
          ws[k] = w;
          break;
        }
      }
      if (ws[k] !== null) break;
    }
    el.style.width = "";
    el.style.whiteSpace = "";
    el.style.paddingBlock = "";
  });
  return setNames(tags, ws, natural);
}

/**
 * Fits the dish and its names into what is free on screen. The dish shrinks towards its foot and
 * its parts rise from there, one step per level, into the space above it: up to the top of the
 * screen, and left of the close button once they come as high as that. The dish gets as small as
 * that takes (never smaller than LEAST: then the steps get shorter instead) and, when height is
 * short, sits down a little into the free bottom of its picture. `named[k]` is the part the k-th
 * name belongs to; names are ordered bottom-up.
 */
function fitStack(dom: StackDom, parts: DishParts, named: number[]): StackPose {
  const w = dom.box.offsetWidth;
  const rect = dom.box.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const [l, t, r, b] = parts.box;
  const wide = (r - l) * w;
  // the highest a part may get (px from the top of the box, mostly above it), the height that leaves above the foot, how far the foot may sink
  const ceil = Math.min(t * w, HEAD - rect.top);
  const tall = b * w - ceil;
  const low = clamp((1 - b - 0.02) * w, 0, 0.1 * w);
  const want = clamp(RISE / parts.layers.reduce((m, p) => Math.max(m, p.level), 1), STEP, STEP_MOST);
  // how high the dish reaches when it is apart, in widths of its own picture
  const reach = parts.layers.reduce((m, p) => Math.max(m, b - p.box[1] + p.level * want), 0);

  const lay = (tags: boolean, narrow: boolean) => {
    const right = vw - (narrow ? BUTTON : EDGE);
    const room = Math.min(right - EDGE, 640);
    // the names get what the dish leaves at its smallest; long ones are broken into lines for that
    const names = tags ? fitNames(dom.tags, Math.floor(room - LEAD - LEAST * wide)) : null;
    const tagW = names ? names.w : 0;
    const big = Math.min(MOST, tags ? (room - LEAD - tagW) / wide : MOST);
    const sink = clamp(big * w * reach - tall, 0, low);
    const scale = clamp(Math.min(big, (tall + sink) / (w * reach)), LEAST, MOST);
    let step = want;
    for (const p of parts.layers) if (p.level > 0) step = Math.min(step, ((tall + sink) / (scale * w) - (b - p.box[1])) / p.level);
    const gap = Math.max(0, step) * scale * w;
    const total = scale * wide + (tags ? LEAD + tagW : 0);
    const left = clamp(rect.left + w / 2 - total / 2, EDGE, Math.max(EDGE, right - total));
    const at = (y: number, level: number) => b * w + sink - scale * (b - y) * w - level * gap;
    return { tags, narrow, names, tagW, scale, sink, gap, left, fits: big >= LEAST - 0.001, top: parts.layers.reduce((m, p) => Math.min(m, at(p.box[1], p.level)), w), /* a name stands beside the middle of its part */ ys: named.map((i) => at((parts.layers[i].box[1] + parts.layers[i].box[3]) / 2, parts.layers[i].level)) };
  };
  const place = (tags: boolean) => {
    const f = lay(tags, false);
    return rect.top + f.top - (tags ? TAG_LINE : 0) < CLEAR ? lay(tags, true) : f;
  };

  let f = place(dom.tags.length > 0);
  let pitch = 2 * MIN_PITCH;
  if (f.tags && f.names) {
    // names keep their order and a line's distance: parts that float at one height push their names apart (stackRig does that while it draws);
    // a name of two lines takes a line more of that distance, half of it on either side
    const settle = (hs: number[]) => {
      const ys = [...f.ys];
      for (let k = 1; k < ys.length; k++) ys[k] = Math.min(ys[k], ys[k - 1] - NAME_PITCH - ((hs[k - 1] + hs[k]) / 2 - TAG_LINE));
      return ys;
    };
    let set = f.names;
    if (f.narrow && set.ws.some((x) => x !== null)) {
      // only the names up beside the close button have to stay left of it: one that stands under it and was
      // broken for its sake goes back onto one line (the names above come down by that, never up)
      const at = settle(set.hs);
      const long = vw - EDGE - (f.left + f.scale * wide + LEAD);
      const ws = set.ws.map((x, k) => (x !== null && set.full[k] <= long && rect.top + at[k] - set.hs[k] / 2 - 4 >= CLEAR ? null : x));
      if (ws.some((x, k) => x !== set.ws[k])) {
        set = setNames(dom.tags, ws, set.full);
        f = { ...f, names: set };
      }
    }
    const hs = set.hs;
    const more = (k: number) => (hs[k - 1] + hs[k]) / 2 - TAG_LINE;
    const ys = settle(hs);
    for (let k = 1; k < ys.length; k++) pitch = Math.min(pitch, ys[k - 1] - ys[k] - more(k));
    const pushed = ys.reduce((m, y, k) => Math.min(m, y - f.ys[k]), 0);
    const last = ys.length - 1;
    // no names when there is no width for them, when the parts hardly part, or when a name would stand far from its part or leave the screen
    if (!f.fits || f.gap < 8 || rect.top + ys[last] - TAG_LINE - (hs[last] - TAG_LINE) / 2 < EDGE || pushed < -FAR * w) f = place(false);
  }
  // the names stay as the chosen layout set them (a try for another width may have set them differently)
  const names = f.tags && f.names ? setNames(dom.tags, f.names.ws) : setNames(dom.tags, dom.tags.map(() => null));
  // a name is as high as fits between its neighbours at the end of the burst, where the slow motion begins
  const pad = clamp((BURST * pitch - TAG_LINE - 1) / 2, 1, 3.2);
  return { w, scale: f.scale, sink: f.sink, gap: f.gap, tags: f.tags, x: f.left + (f.scale * wide) / 2 - (rect.left + ((l + r) / 2) * w), tagX: f.left + f.scale * wide + LEAD - rect.left, pad, rooms: names.hs.map((h, k) => (h + (names.hs[k + 1] ?? h)) / 2 + 2 * pad + 1) };
}

function stackRig(dom: StackDom, parts: DishParts, named: number[]): Rig {
  const levels = parts.layers.reduce((m, p) => Math.max(m, p.level), 0) + 1;
  const zs = Array.from({ length: levels }, () => 0);
  const b = parts.box[3];
  const moved = [dom.ground, dom.whole, ...dom.layers, ...dom.tags, ...(dom.under ? [dom.under] : [])];
  let pose: StackPose | null = null;
  return {
    levels,
    arm(still) {
      pose = fitStack(dom, parts, named);
      for (const el of dom.tags) el.style.paddingBlock = `${n2(pose.pad)}px`;
      dom.stack.style.visibility = "visible";
      if (!still) for (const el of moved) el.style.willChange = "transform, opacity";
    },
    disarm() {
      pose = null;
      dom.stack.style.visibility = "";
      for (const el of moved) {
        el.style.willChange = "";
        el.style.transform = "";
        el.style.opacity = "";
      }
      for (const el of dom.tags) {
        el.style.paddingBlock = "";
        el.style.whiteSpace = "";
        el.style.width = "";
        el.style.borderRadius = "";
      }
    },
    draw(shot) {
      if (!pose) return;
      const p = pose;
      const e = shot.e;
      const s = 1 + (p.scale - 1) * e;
      const x = n2(p.x * e);
      const foot = n2(p.sink * e);
      const y = shot.hop * p.w + p.sink * e;
      // pressed down the dish gets wider; all of it is sized around the middle of its foot (the elements' transform-origin)
      const sy = s * (1 - shot.press);
      const size = `scale(${n4(s * (1 + 0.5 * shot.press))},${n4(sy)})`;
      for (let k = 1; k < levels; k++) zs[k] = zs[k - 1] + p.gap * shot.gaps[k];
      for (let i = 0; i < dom.layers.length; i++) dom.layers[i].style.transform = `translate3d(${x}px,${n2(y - zs[parts.layers[i].level])}px,0) ${size}`;
      // the one picture lies over its parts and gives way to them; the shadow on the table comes in under them and stays there
      dom.whole.style.transform = `translate3d(${x}px,${n2(y)}px,0) ${size}`;
      dom.whole.style.opacity = String(n4(shot.mix));
      dom.ground.style.transform = `translate3d(${x}px,${foot}px,0) scale(${n4(s)})`;
      dom.ground.style.opacity = String(n4(1 - shot.mix));
      if (dom.under) dom.under.style.transform = `translate3d(${x}px,${foot}px,0) scale(${n4(s)})`;
      // a name stands beside the middle of its part and comes in when the part has come free; it never comes
      // closer to the name below than its own height, however close their parts are right now
      const px = window.devicePixelRatio || 1;
      let floor = Infinity;
      for (let k = 0; p.tags && k < dom.tags.length; k++) {
        const part = parts.layers[named[k]];
        const a = ramp(shot.gaps[Math.min(levels - 1, Math.max(1, part.level))], NAMED[0], NAMED[1]) * ramp(e, 0.5, 0.85);
        const ty = Math.min(floor, b * p.w + y - sy * (b - (part.box[1] + part.box[3]) / 2) * p.w - zs[part.level]);
        floor = ty - p.rooms[k] * a;
        dom.tags[k].style.transform = `translate3d(${Math.round((p.tagX + (1 - a) * 12) * px) / px}px,${Math.round(ty * px) / px}px,0) translateY(-50%)`;
        dom.tags[k].style.opacity = String(n4(a));
      }
    },
  };
}

/* ───────────────────────── what both have in common on the page ───────────────────────── */

/** how long the dish stays apart: longer when there are more names to read, shorter when nobody asked */
const holdFor = (n: number, auto: boolean) => (auto ? 1000 + 130 * n : 1500 + 260 * n);

const pic = (src: string, sizes: string) => getImageProps({ src: render(src), alt: "", width: 900, height: 900, sizes }).props;
const FILL = "absolute inset-0 h-full w-full object-contain";
const TAG = "absolute left-0 top-0 whitespace-nowrap rounded-full bg-ink px-2.5 py-[0.2rem] text-[0.8125rem] font-semibold leading-[1.15] text-paper opacity-0 [text-wrap:balance]";
const decoded = (im: HTMLImageElement) => im.decode().then(() => true, () => false);

/**
 * The life of a picture that comes apart: it waits for its files, shows the hint to a first-time
 * guest, comes apart once by itself shortly after the sheet has opened and then on every tap.
 * `rig` builds the thing that is moved from the rendered elements; `names` is how many names there
 * are to read; `of` is what the picture is made of (a new one starts over). `onReady`: the picture
 * can be shown (the one marked [data-lead] is decoded, or all of them when there is none);
 * `onBroken`: a file did not load (without it a missing file is simply not drawn).
 */
function useApart(rig: (root: HTMLElement, box: HTMLElement) => Rig, names: number, of: unknown, frozen: boolean, onReady: (() => void) | undefined, onBroken?: () => void) {
  const reduce = useReducedMotion() ?? false;
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLButtonElement>(null);
  const engine = useRef<ReturnType<typeof createShow> | null>(null);
  const born = useRef(0);
  const touched = useRef(false);
  const ready = useRef(onReady);
  ready.current = onReady;
  const broken = useRef(onBroken);
  broken.current = onBroken;
  const build = useRef(rig);
  build.current = rig;
  const [phase, setPhase] = useState<Phase>("rest");
  const [loaded, setLoaded] = useState(false);
  const [hint, setHint] = useState(false);

  useEffect(() => {
    const el = root.current;
    const btn = box.current;
    if (!el || !btn) return;
    born.current = performance.now();
    const e = createShow(build.current(el, btn), setPhase);
    engine.current = e;
    let live = true;
    const lead = el.querySelector<HTMLImageElement>("[data-lead] img");
    if (lead) void decoded(lead).then((ok) => live && ok && ready.current?.());
    void Promise.all(Array.from(el.querySelectorAll("img")).map(decoded)).then((oks) => {
      if (!live) return;
      if (broken.current && oks.includes(false)) return broken.current();
      setLoaded(true);
      if (!lead) ready.current?.();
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
  }, [of]);

  // once by itself, shortly after the sheet has opened, so that the guest finds out
  useEffect(() => {
    if (!loaded || reduce || frozen) return;
    const id = window.setTimeout(() => !touched.current && engine.current?.open(holdFor(names, true)), Math.max(350, AUTO - (performance.now() - born.current)));
    return () => window.clearTimeout(id);
  }, [loaded, reduce, frozen, names]);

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
    if (!reduce) return e.toggle(holdFor(names, false));
    // reduced motion: nothing flies, the two pictures change places in a short fade
    el.style.opacity = "0";
    window.setTimeout(() => {
      engine.current?.jump(engine.current.phase() === "rest");
      el.style.opacity = "";
    }, 160);
  };

  return { root, box, phase, loaded, tap, /** the "tap" chip is on */ hinting: hint && loaded && phase === "rest" && !frozen };
}

/** The chip that tells a first-time guest that the picture answers a tap. */
function Hint({ on, children }: { on: boolean; children: string }) {
  return (
    <span className={`chip absolute bottom-[3%] right-[1%] !bg-ink !text-paper transition-opacity duration-300 ${on ? "" : "opacity-0"}`}>
      <Icon name="layers" size={15} />
      {children}
    </span>
  );
}

const all = (el: HTMLElement, sel: string) => Array.from(el.querySelectorAll<HTMLElement>(sel));

/**
 * A pizza in the dish sheet, drawn from its separate layers (dough, sauce, cheese, toppings) so
 * that a tap can take it apart. Fills its parent, which must be positioned and square.
 */
export function PizzaApart({ layers, sizes, frozen = false, onReady }: { layers: PizzaLayer[]; sizes: string; /** the sheet is closing: stop where it is */ frozen?: boolean; /** all pictures are decoded */ onReady?: () => void }) {
  const { d } = useI18n();
  const a = d.menu.apart;
  const names = useMemo(() => {
    const sauces: Record<string, string> = a.sauces;
    const toppings: Record<string, string> = a.toppings;
    return layers.map((l) => (l.kind === "dough" ? a.dough : l.kind === "cheese" ? a.cheese : l.kind === "base" ? a.base : ((l.kind === "sauce" ? sauces : toppings)[l.key ?? ""] ?? "")));
  }, [layers, a]);
  const firstTop = layers.findIndex((l) => l.kind === "topping");
  const { root, box, phase, tap, hinting } = useApart(
    (el, btn) => pizzaRig({ box: btn, under: all(el, "[data-under]"), edge: el.querySelector<HTMLElement>("[data-edge]"), layers: all(el, "[data-layer]"), shades: all(el, "[data-shade]").map((s) => ({ el: s, of: Number(s.dataset.of), on: Number(s.dataset.on) })), tags: all(el, "[data-tag]") }),
    layers.length,
    layers,
    frozen,
    onReady,
  );

  return (
    <div ref={root} className={`absolute inset-0 transition-opacity duration-150 ${frozen && phase !== "rest" ? "opacity-0" : ""}`}>
      <button ref={box} type="button" onClick={tap} aria-label={a.label} aria-pressed={phase === "out" || phase === "hold"} className="absolute inset-0 block cursor-pointer touch-manipulation select-none rounded-full outline-offset-4 [-webkit-tap-highlight-color:transparent]">
        {layers.map((l, i) => {
          const img = pic(partSrc(l.file), sizes);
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
                      const top = pic(partSrc(t.file), sizes);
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
          <span key={layers[i].file} data-tag className={`${TAG} ${name ? "" : "hidden"}`}>
            {name}
          </span>
        ))}
        <Hint on={hinting}>{a.hint}</Hint>
      </span>
    </div>
  );
}

/**
 * Any other dish in the dish sheet that was rendered in parts (dishLayers in lib/parts.ts): a burger,
 * a plate of pasta, a glass. While nothing moves it is its one whole picture, exactly as in the list;
 * the parts lie unseen under it and take over in the moment it is pressed down, then fly apart, each
 * with its name. Should a part not load, the dish is what it was before it had parts: one picture
 * that hops (DishHop). Fills its parent, which must be positioned and square.
 */
export function DishApart({ parts, sizes, frozen = false, onReady, onFail }: { parts: DishParts; sizes: string; /** the sheet is closing: stop where it is */ frozen?: boolean; /** the whole picture is decoded */ onReady?: () => void; /** the whole picture did not load */ onFail?: () => void }) {
  const [flat, setFlat] = useState(false);
  if (flat) return <DishHop src={parts.whole} sizes={sizes} frozen={frozen} onReady={onReady} onFail={onFail} />;
  return <DishStack parts={parts} sizes={sizes} frozen={frozen} onReady={onReady} onBroken={() => setFlat(true)} />;
}

function DishStack({ parts, sizes, frozen, onReady, onBroken }: { parts: DishParts; sizes: string; frozen: boolean; onReady?: () => void; onBroken: () => void }) {
  const { d } = useI18n();
  const a = d.menu.apart;
  // one name per part that has one, bottom-up
  const tags = useMemo(() => {
    const names: Record<string, string> = a.parts;
    return parts.layers
      .map((l, i) => ({ i, level: l.level, text: l.name ? (names[l.name] ?? "") : "" }))
      .filter((t) => t.text)
      .sort((p, q) => p.level - q.level);
  }, [parts, a]);
  const { root, box, phase, tap, hinting } = useApart(
    (el, btn) => stackRig({ box: btn, under: el.querySelector<HTMLElement>("[data-under]"), ground: el.querySelector<HTMLElement>("[data-ground]") ?? btn, whole: el.querySelector<HTMLElement>("[data-whole]") ?? btn, stack: el.querySelector<HTMLElement>("[data-stack]") ?? btn, layers: all(el, "[data-layer]"), tags: all(el, "[data-tag]") }, parts, tags.map((t) => t.i)),
    tags.length,
    parts,
    frozen,
    onReady,
    onBroken,
  );
  // everything is sized around the middle of the dish's foot
  const origin = { transformOrigin: `${n2(((parts.box[0] + parts.box[2]) / 2) * 100)}% ${n2(parts.box[3] * 100)}%` };
  const whole = pic(parts.whole, sizes);
  const shadow = pic(parts.shadow, sizes);

  return (
    <div ref={root} className={`absolute inset-0 transition-opacity duration-150 ${frozen && phase !== "rest" ? "opacity-0" : ""}`}>
      <button ref={box} type="button" onClick={tap} aria-label={a.labelDish} aria-pressed={phase === "out" || phase === "hold"} className="absolute inset-0 block cursor-pointer touch-manipulation select-none rounded-3xl outline-offset-4 [-webkit-tap-highlight-color:transparent]">
        {/* the dish's shadow on the card */}
        <span data-under className="absolute inset-0" style={origin}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={whole.src} srcSet={whole.srcSet} sizes={whole.sizes} alt="" decoding="async" draggable={false} className={`${FILL} translate-x-[10px] translate-y-[22px] opacity-50 blur-[10px] brightness-0`} />
        </span>
        <span data-ground className="absolute inset-0 opacity-0" style={origin}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shadow.src} srcSet={shadow.srcSet} sizes={shadow.sizes} alt="" decoding="async" draggable={false} className={FILL} />
        </span>
        <span data-stack className="invisible absolute inset-0">
          {parts.layers.map((l) => {
            const img = pic(l.src, sizes);
            return (
              <span key={l.src} data-layer className="absolute inset-0" style={origin}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.src} srcSet={img.srcSet} sizes={img.sizes} alt="" decoding="async" draggable={false} className={FILL} />
              </span>
            );
          })}
        </span>
        <span data-whole data-lead className="absolute inset-0" style={origin}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={whole.src} srcSet={whole.srcSet} sizes={whole.sizes} alt="" loading="eager" decoding="async" draggable={false} className={FILL} />
        </span>
      </button>
      <span aria-hidden className="pointer-events-none absolute inset-0">
        {tags.map((t) => (
          <span key={parts.layers[t.i].src} data-tag className={TAG}>
            {t.text}
          </span>
        ))}
        <Hint on={hinting}>{a.hint}</Hint>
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
  const picture = useRef<HTMLSpanElement>(null);
  const shade = useRef<HTMLSpanElement>(null);
  const born = useRef(0);
  const m = useRef({ s: spring(), raf: 0, last: 0, timer: 0, side: 1 });
  const ready = useRef(onReady);
  ready.current = onReady;
  const fail = useRef(onFail);
  fail.current = onFail;
  const local = src.startsWith("/media/") || src.startsWith("/uploads/");
  const img = local ? pic(src, sizes) : { src, srcSet: undefined, sizes: undefined };

  useEffect(() => {
    const st = m.current;
    born.current = performance.now();
    let live = true;
    picture.current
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
    const a = picture.current;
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
    if (reduce || frozen || !picture.current || !shade.current || performance.now() - born.current < OPENING) return;
    window.clearTimeout(st.timer);
    if (st.s.x < 0.2) st.side = -st.side;
    aim(st.s, 1, 520, 30);
    st.timer = window.setTimeout(() => aim(st.s, 0, 330, 21), 230);
    if (st.raf) return;
    picture.current.style.willChange = "transform";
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
      <span ref={picture} className="absolute inset-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={img.src} srcSet={img.srcSet} sizes={img.sizes} alt="" loading="eager" decoding="async" draggable={false} className={FILL} />
      </span>
    </div>
  );
}
