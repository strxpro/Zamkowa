"use client";
/**
 * A time as two boxes — hours | minutes — used wherever a guest picks one (booking, ordering).
 *
 * Each box is a short wheel: the chosen value large in the middle, the previous and the next one
 * dimmed above and below. It turns by dragging, by the mouse wheel, by a tap on a neighbour or its
 * chevron, and by the arrow keys (the value below is the later one, as it is drawn).
 *
 * The boxes only ever land on a time from `options` with `ok: true`. Times that cannot be chosen
 * (full, passed, too soon) are drawn struck through and skipped; when the hour changes the minutes
 * snap to the nearest quarter that hour really has. The minute values are read from the options,
 * so a 30-minute list simply gives a wheel with 00 and 30.
 *
 * When the time the guest had goes away (another day, the party grew, somebody was quicker) the
 * boxes stay on it, greyed, `onChange(null)` is sent and the line underneath offers the nearest
 * time that can be chosen. The very first time shown is the first one that is free.
 *
 * Motion: one spring per box on a transform; nothing else moves, nothing changes size. With
 * reduced motion the value just swaps.
 */
import { animate, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform } from "motion/react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { fill } from "@/lib/fill";
import { cx } from "@/lib/util";
import { Icon } from "./icon";
import "./time-boxes.css";

export type TimeOption = {
  /** "HH:mm" */
  time: string;
  /** false: drawn struck through, never landed on */
  ok: boolean;
  /** colour of the dot in the line under the boxes */
  tone?: "ok" | "warn";
  /** what the line under the boxes says about this time ("13 wolnych stolików") */
  note?: string;
};

/** lib/dict/time.ts; `none` may be replaced by a sentence that fits the page better */
export type TimeLabels = { hour: string; minute: string; hourUp: string; hourDown: string; minuteUp: string; minuteDown: string; off: string; none: string; nearest: string };

/** px: one value of a wheel */
const ROW = 52;
/** px: the strip above and below the three values, where the chevrons are */
const CAP = 24;

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const hourOf = (time: string) => time.slice(0, 2);
const minuteOf = (time: string) => time.slice(3, 5);

/** Minutes from midnight in list order; an evening that runs past midnight keeps counting (00:15 → 1455). */
function timeline(options: TimeOption[]): number[] {
  let add = 0;
  let prev = -1;
  return options.map((o) => {
    let m = minutesOf(o.time) + add;
    if (m < prev) {
      add += 1440;
      m += 1440;
    }
    prev = m;
    return m;
  });
}

/** Index of the listed time nearest to `want` among those that pass `test` (a tie goes to the later one); -1 = none. */
function nearest(line: number[], want: number, test: (i: number) => boolean): number {
  let best = -1;
  let gap = Infinity;
  for (let i = 0; i < line.length; i++) {
    if (!test(i)) continue;
    const d = Math.min(Math.abs(line[i] - want), Math.abs(line[i] - want - 1440));
    if (d <= gap) {
      best = i;
      gap = d;
    }
  }
  return best;
}

export function TimeBoxes({
  options,
  value,
  near = null,
  onChange,
  labels,
  label,
  loading = false,
  align = "center",
  className,
}: {
  /** the times of the day in order; the ones with `ok: false` are shown but cannot be chosen */
  options: TimeOption[];
  /** the chosen time; null = nothing chosen (yet, or any more) */
  value: string | null;
  /** with nothing chosen, stay close to this time (the guest's last choice) */
  near?: string | null;
  /** `auto` is true when the boxes changed the time themselves (first load, a time that went away) */
  onChange: (time: string | null, auto: boolean) => void;
  labels: TimeLabels;
  /** name of the pair for screen readers */
  label: string;
  /** the times are on their way: the boxes keep their size and wait */
  loading?: boolean;
  align?: "center" | "start";
  className?: string;
}) {
  const still = useReducedMotion() ?? false;
  /** what the boxes showed last: they stay there when `value` is taken away */
  const [last, setLast] = useState<string | null>(null);

  const model = useMemo(() => {
    const index = new Map(options.map((o, i) => [o.time, i]));
    const hours: string[] = [];
    for (const o of options) if (!hours.includes(hourOf(o.time))) hours.push(hourOf(o.time));
    const minutes = [...new Set(options.map((o) => minuteOf(o.time)))].sort();
    return { index, hours, minutes, line: timeline(options) };
  }, [options]);

  const want = value ?? last ?? near;
  const at = useMemo(() => {
    if (!options.length) return -1;
    if (want) return model.index.get(want) ?? nearest(model.line, minutesOf(want), () => true);
    const first = options.findIndex((o) => o.ok);
    return first === -1 ? 0 : first;
  }, [options, model, want]);
  const shown = at === -1 ? null : options[at];
  const shownTime = shown?.time ?? null;
  const shownOk = shown?.ok ?? false;

  useEffect(() => {
    if (shownTime) setLast(shownTime);
  }, [shownTime]);

  // the chosen time is the one in the boxes, as long as that one can really be chosen
  const emit = useRef(onChange);
  useEffect(() => {
    emit.current = onChange;
  });
  useEffect(() => {
    if (loading) return;
    const next = shownOk ? shownTime : null;
    if (next !== value) emit.current(next, true);
  }, [loading, shownTime, shownOk, value]);

  const hourItems = useMemo(() => model.hours.map((h) => ({ label: h, ok: options.some((o) => o.ok && hourOf(o.time) === h) })), [model, options]);
  const minuteItems = useMemo(
    () =>
      model.minutes.map((m) => {
        const i = shownTime ? model.index.get(`${hourOf(shownTime)}:${m}`) : undefined;
        return { label: m, ok: i !== undefined && options[i].ok };
      }),
    [model, options, shownTime],
  );
  const hi = shownTime ? model.hours.indexOf(hourOf(shownTime)) : 0;
  const mi = shownTime ? model.minutes.indexOf(minuteOf(shownTime)) : 0;

  /** another hour: keep the minutes when that hour has them, otherwise take its nearest quarter */
  const pickHour = (to: number) => {
    const hour = model.hours[to];
    const minute = shownTime ? Number(minuteOf(shownTime)) : 0;
    let best: string | null = null;
    let gap = Infinity;
    for (const o of options) {
      if (!o.ok || hourOf(o.time) !== hour) continue;
      const d = Math.abs(Number(minuteOf(o.time)) - minute);
      // two quarters equally far: the one nearer in real time (the late one of an earlier hour)
      if (d < gap || (d === gap && to < hi)) {
        best = o.time;
        gap = d;
      }
    }
    if (best) onChange(best, false);
  };
  const pickMinute = (to: number) => {
    if (shownTime) onChange(`${hourOf(shownTime)}:${model.minutes[to]}`, false);
  };

  const idle = loading || !shown;
  const alt = shown && !shown.ok ? nearest(model.line, model.line[at], (i) => options[i].ok) : -1;

  return (
    <div className={className}>
      <div role="group" aria-label={label} aria-busy={loading || undefined} className={cx("tb-boxes flex items-center gap-1.5 min-[360px]:gap-2.5", align === "center" ? "justify-center" : "justify-start")}>
        <Wheel items={hourItems} index={hi} chosen={shownOk} loading={idle} still={still} label={labels.hour} up={labels.hourUp} down={labels.hourDown} off={labels.off} onPick={pickHour} />
        <span aria-hidden="true" className="display tb-colon">
          :
        </span>
        <Wheel items={minuteItems} index={mi} loop={minuteItems.length > 2} chosen={shownOk} loading={idle} still={still} label={labels.minute} up={labels.minuteUp} down={labels.minuteDown} off={labels.off} onPick={pickMinute} />
      </div>

      {/* one line about the time in the boxes: always one row of the same height (the words may take two short lines in it) */}
      <div role="status" className={cx("mt-3 flex min-h-11 items-center gap-2.5 font-semibold leading-[1.25]", align === "center" ? "justify-center" : "justify-start")}>
        {idle ? (
          loading && <span className="skeleton h-5 w-44 max-w-full" />
        ) : shown.ok ? (
          shown.note && (
            <>
              <span className={cx("size-2.5 shrink-0 rounded-full", shown.tone === "warn" ? "bg-warn" : "bg-ok")} />
              <span className="tnum min-w-0">{shown.note}</span>
            </>
          )
        ) : (
          <>
            <span className="size-2.5 shrink-0 rounded-full bg-fg/30" />
            <span className="tnum min-w-0">{fill(labels.none, { time: shown.time })}</span>
            {alt !== -1 && (
              <button type="button" aria-label={fill(labels.nearest, { time: options[alt].time })} onClick={() => onChange(options[alt].time, false)} className="tnum ml-1 inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-accent px-4 text-on-accent transition-transform duration-150 active:scale-95">
                {/* on a narrow phone the chip is the time alone; the words before it stay for screen readers */}
                {labels.nearest.split("{time}").map((part, i) => (
                  <Fragment key={i}>
                    {i > 0 && options[alt].time}
                    {part.trim() && <span className="max-[419px]:hidden">{part.trim()}</span>}
                  </Fragment>
                ))}
                <Icon name="arrow" size={17} strokeWidth={2.2} className="min-[420px]:hidden" />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────────── one box ───────────────────────────── */

type WheelItem = { label: string; ok: boolean };
type Drag = { id: number; y0: number; p0: number; moved: boolean; lastY: number; lastT: number; v: number; steps: number };

/** when the page was last scrolled by a mouse wheel that was not over a box */
let pageWheelAt = -1e9;
let watching = false;
function watchPageWheel() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  window.addEventListener(
    "wheel",
    (e) => {
      if (!(e.target instanceof Element) || !e.target.closest("[data-timebox]")) pageWheelAt = e.timeStamp;
    },
    { passive: true, capture: true },
  );
}

/**
 * A wheel of values. `pos` is where the wheel is, in values (1.5 = half way between the second and
 * the third); a looping wheel counts on past its ends, so it can always take the short way round.
 * Two strips ride on it: the small dimmed values, and the same values large inside the lens that
 * sits over the middle row. No value changes size or colour while it moves.
 */
function Wheel({
  items,
  index,
  loop = false,
  chosen,
  loading,
  still,
  label,
  up,
  down,
  off,
  onPick,
}: {
  items: WheelItem[];
  /** the value in the middle */
  index: number;
  /** after the last value comes the first again (minutes) */
  loop?: boolean;
  /** the time in the boxes is the chosen one: the lens is filled */
  chosen: boolean;
  loading: boolean;
  still: boolean;
  label: string;
  up: string;
  down: string;
  off: string;
  onPick: (index: number) => void;
}) {
  const n = items.length;
  const pos = useMotionValue(index);
  const y = useTransform(pos, (p) => (1 - p) * ROW);
  /** the whole value nearest to `pos`: only the few values around it are drawn */
  const [base, setBase] = useState(index);
  const baseNow = useRef(index);
  const [, redraw] = useState(0);
  /** where the wheel rests or is going to (counts past the ends on a looping wheel) */
  const heading = useRef(index);
  /** the value last reported to the parent */
  const sent = useRef(index);
  const run = useRef<ReturnType<typeof animate> | null>(null);
  const drag = useRef<Drag | null>(null);
  const draggedAt = useRef(-1e9);
  const box = useRef<HTMLDivElement>(null);
  const names = items.map((i) => i.label).join(" ");
  const namesNow = useRef(names);

  const mod = useCallback((k: number) => (n ? ((k % n) + n) % n : 0), [n]);

  useMotionValueEvent(pos, "change", (p) => {
    const r = Math.round(p);
    if (r === baseNow.current) return;
    baseNow.current = r;
    setBase(r);
  });

  const moveTo = useCallback(
    (k: number, velocity = 0) => {
      heading.current = k;
      run.current?.stop();
      if (still) pos.jump(k);
      else run.current = animate(pos, k, { type: "spring", stiffness: 460, damping: 40, velocity, restDelta: 0.002, restSpeed: 0.02 });
    },
    [pos, still],
  );

  // follow the parent: another value (the minutes snapped), another list (another day)
  useEffect(() => {
    sent.current = index;
    if (!n || drag.current?.moved) return;
    if (namesNow.current !== names) {
      namesNow.current = names;
      run.current?.stop();
      pos.jump(index);
      heading.current = index;
      return;
    }
    const cur = heading.current;
    let k = index;
    if (loop) {
      const d = mod(index - cur);
      k = cur + (d > n / 2 ? d - n : d);
    }
    if (k !== cur) moveTo(k);
  });

  /** the next value that can be chosen in that direction; null at the end */
  const next = (from: number, dir: 1 | -1): number | null => {
    for (let s = 1; s < (loop ? n : n + 1); s++) {
      const k = from + dir * s;
      if (!loop && (k < 0 || k >= n)) return null;
      if (items[mod(k)].ok) return k;
    }
    return null;
  };
  /** the value nearest to a place on the wheel that can be chosen */
  const closest = (p: number): number | null => {
    let best: number | null = null;
    let gap = Infinity;
    const from = loop ? Math.floor(p) - n : 0;
    const to = loop ? Math.floor(p) + n : n - 1;
    for (let k = from; k <= to; k++) {
      if (!items[mod(k)].ok) continue;
      const d = Math.abs(k - p);
      if (d < gap) {
        best = k;
        gap = d;
      }
    }
    return best;
  };

  const commit = (k: number, velocity = 0) => {
    moveTo(k, velocity);
    const i = mod(k);
    if (i !== sent.current) {
      sent.current = i;
      onPick(i);
    }
    // if the parent keeps the old value, the effect above brings the wheel back to it
    redraw((x) => x + 1);
  };
  const step = (dir: 1 | -1) => {
    if (loading || !n) return;
    const k = next(heading.current, dir);
    if (k !== null) return commit(k);
    // the end of the wheel: a small knock against it
    if (still) return;
    run.current?.stop();
    run.current = animate(pos, heading.current, { type: "spring", stiffness: 700, damping: 30, velocity: dir * 5 });
  };
  const stepNow = useRef(step);
  const canStep = (dir: 1 | -1) => !loading && n > 0 && next(index, dir) !== null;
  const canStepNow = useRef(canStep);
  useEffect(() => {
    stepNow.current = step;
    canStepNow.current = canStep;
  });

  /* ── finger / mouse drag ── */
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (loading || !n || (e.pointerType === "mouse" && e.button !== 0)) return;
    run.current?.stop();
    drag.current = { id: e.pointerId, y0: e.clientY, p0: pos.get(), moved: false, lastY: e.clientY, lastT: e.timeStamp, v: 0, steps: 0 };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    const dy = e.clientY - g.y0;
    if (!g.moved) {
      if (Math.abs(dy) < 6) return;
      g.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (still) {
      // no travelling: every row the finger covers swaps the value once
      const want = Math.trunc(-dy / (ROW * 0.8));
      while (g.steps !== want) {
        const dir = want > g.steps ? 1 : -1;
        step(dir);
        g.steps += dir;
      }
      return;
    }
    const dt = e.timeStamp - g.lastT;
    if (dt > 0) g.v = 0.5 * g.v + 0.5 * ((g.lastY - e.clientY) / ROW / dt) * 1000;
    g.lastY = e.clientY;
    g.lastT = e.timeStamp;
    let p = g.p0 - dy / ROW;
    // past the ends the wheel gives way a little, then springs back
    if (!loop) p = p < 0 ? p * 0.3 : p > n - 1 ? n - 1 + (p - (n - 1)) * 0.3 : p;
    pos.set(p);
  };
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    drag.current = null;
    if (!g.moved) {
      // caught in flight and let go: carry on to where it was going
      if (pos.get() !== heading.current) moveTo(heading.current);
      return;
    }
    draggedAt.current = e.timeStamp;
    if (still) return;
    // a flick carries the wheel a little further; a finger that rested does not
    const v = e.type === "pointercancel" || e.timeStamp - g.lastT > 90 ? 0 : Math.max(-16, Math.min(16, g.v));
    commit(closest(pos.get() + v * 0.14) ?? heading.current, v);
  };
  const tap = (dir: 1 | -1, at: number) => {
    // the click that ends a drag is not a tap
    if (at - draggedAt.current < 400) return;
    step(dir);
  };

  /* ── mouse wheel ── */
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    watchPageWheel();
    let sum = 0;
    let lastAt = -1e9;
    let steppedAt = -1e9;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      const now = e.timeStamp;
      // a page that is being scrolled keeps scrolling when a box passes under the cursor
      if (now - pageWheelAt < 400 && now - lastAt > 400) {
        pageWheelAt = now;
        return;
      }
      const dir = e.deltaY > 0 ? 1 : -1;
      // at the end of the wheel the page takes over again
      if (!e.deltaY || !canStepNow.current(dir)) return;
      e.preventDefault();
      e.stopPropagation();
      if (now - lastAt > 300 || Math.sign(sum) !== dir) sum = 0;
      lastAt = now;
      sum += e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
      if (Math.abs(sum) < 40 || now - steppedAt < 90) return;
      sum = 0;
      steppedAt = now;
      stepNow.current(dir);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  /* ── keys: the value below is the later one, as it is drawn ── */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (loading || !n || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === "ArrowUp" || e.key === "PageUp") {
      e.preventDefault();
      step(e.key === "ArrowDown" || e.key === "PageDown" ? 1 : -1);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const open = items.map((it, i) => (it.ok ? i : -1)).filter((i) => i !== -1);
      if (!open.length) return;
      const i = e.key === "Home" ? open[0] : open[open.length - 1];
      const d = mod(i - heading.current);
      commit(loop ? heading.current + (d > n / 2 ? d - n : d) : i);
    }
  };

  const ks: number[] = [];
  if (!loading) for (let k = base - 3; k <= base + 3; k++) if (loop || (k >= 0 && k < n)) ks.push(k);
  const cells = (big: boolean) =>
    ks.map((k) => {
      const it = items[mod(k)];
      return (
        <span key={k} className={cx("tb-cell display tnum", big ? "tb-big" : "tb-small", !it.ok && "tb-off")} style={{ top: k * ROW, height: ROW }}>
          {it.label}
        </span>
      );
    });
  const now = loading || !n ? undefined : items[Math.min(Math.max(index, 0), n - 1)];
  const numbers = items.map((i) => Number(i.label));
  const upOk = canStep(-1);
  const downOk = canStep(1);

  return (
    <div ref={box} data-timebox className="tb-box" style={{ height: 2 * CAP + 3 * ROW }} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd} onKeyDown={onKeyDown}>
      <div
        role="spinbutton"
        tabIndex={loading ? -1 : 0}
        aria-label={label}
        aria-disabled={loading || undefined}
        aria-valuenow={now ? Number(now.label) : undefined}
        aria-valuemin={now ? Math.min(...numbers) : undefined}
        aria-valuemax={now ? Math.max(...numbers) : undefined}
        aria-valuetext={now ? (now.ok ? now.label : `${now.label} — ${off}`) : undefined}
        className="tb-window"
        style={{ top: CAP, height: 3 * ROW }}
      >
        <motion.div aria-hidden="true" className="tb-strip" style={{ y }}>
          {cells(false)}
        </motion.div>
        <div className={cx("tb-lens", loading ? "skeleton" : chosen && "tb-on")} style={{ top: ROW, height: ROW }}>
          <span className="tb-plate" />
          <motion.div aria-hidden="true" className="tb-strip" style={{ y, top: -ROW }}>
            {cells(true)}
          </motion.div>
        </div>
      </div>
      <button type="button" tabIndex={-1} aria-label={up} aria-disabled={!upOk} className="tb-tap tb-tap-up" style={{ height: CAP + ROW }} onClick={(e) => upOk && tap(-1, e.timeStamp)}>
        <Icon name="chevronDown" size={18} strokeWidth={2.2} className="rotate-180" />
      </button>
      <button type="button" tabIndex={-1} aria-label={down} aria-disabled={!downOk} className="tb-tap tb-tap-down" style={{ height: CAP + ROW }} onClick={(e) => downOk && tap(1, e.timeStamp)}>
        <Icon name="chevronDown" size={18} strokeWidth={2.2} />
      </button>
    </div>
  );
}
