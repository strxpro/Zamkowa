"use client";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { planWords, plural } from "@/lib/dict/reserve";
import { t as pick, type Locale } from "@/lib/i18n";
import type { FloorDecor, FloorZone, Settings, TableShape } from "@/lib/types";
import { clamp, cx } from "@/lib/util";
import { gap, type PlanTable, type TableState } from "./logic";

export type { PlanTable, TableState } from "./logic";

/**
 * The room as an SVG in plan units (floor.width × floor.height): zones tinted by their accent,
 * decor, tables drawn by shape with a dot per seat. Colours come from the current theme's CSS
 * variables, so the same plan works on every section background:
 *   free = accent outline · soon = dashed outline · taken = muted fill · blocked = faint, dotted ·
 *   selected = filled accent with a spring "pop".
 * Always fits the container's width (nothing to pinch); every table has an enlarged, invisible
 * hit area so it can be tapped on a 360 px phone. With `orient="auto"` a wide plan turns upright
 * in a narrow container, which makes the tables about 1.5× larger on a phone.
 */
export type FloorPlanProps = {
  floor: Settings["floor"];
  tables: PlanTable[];
  state: Record<string, TableState>;
  selected?: string[];
  /** omitted → read-only */
  onSelect?: (tableId: string) => void;
  locale: Locale;
  /** home-page teaser: no labels except table numbers */
  compact?: boolean;
  className?: string;
  /** tables shown faded (wrong size for the party, other zone); they still report taps so the page can say why */
  dimmed?: string[];
  /** a short second line under the table number ("do 19:30", "Anna 18:00") — staff screens */
  sub?: Record<string, string>;
  /** "auto": turn a wide plan upright when the container is narrow. Default "landscape" (the plan as drawn). */
  orient?: "landscape" | "auto";
};

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const PAINT: CSSProperties = { transition: `fill .4s ${EASE}, stroke .4s ${EASE}, opacity .4s ${EASE}, fill-opacity .4s ${EASE}, stroke-opacity .4s ${EASE}` };

/* ───────────────────────────── table drawing ───────────────────────────── */

export type TableLook = "free" | "soon" | "taken" | "blocked" | "selected";

const looks: Record<TableLook, { body: string; stroke: string; dash?: string; strokeOpacity: number; text: string; textOpacity: number; seat: string; seatOpacity: number }> = {
  free: { body: "var(--card)", stroke: "var(--accent)", strokeOpacity: 1, text: "var(--fg)", textOpacity: 1, seat: "var(--accent)", seatOpacity: 0.85 },
  soon: { body: "var(--card)", stroke: "var(--accent)", dash: "9 8", strokeOpacity: 1, text: "var(--fg)", textOpacity: 0.9, seat: "var(--accent)", seatOpacity: 0.45 },
  taken: { body: "color-mix(in oklab, var(--fg) 20%, var(--bg))", stroke: "var(--fg)", strokeOpacity: 0, text: "var(--fg)", textOpacity: 0.55, seat: "var(--fg)", seatOpacity: 0.3 },
  blocked: { body: "color-mix(in oklab, var(--fg) 5%, var(--bg))", stroke: "var(--fg)", dash: "2 8", strokeOpacity: 0.4, text: "var(--fg)", textOpacity: 0.35, seat: "var(--fg)", seatOpacity: 0.12 },
  selected: { body: "var(--accent)", stroke: "var(--accent)", strokeOpacity: 1, text: "var(--on-accent)", textOpacity: 1, seat: "var(--accent)", seatOpacity: 1 },
};

/** trigonometry differs in the last digit between the server and the browser: round it away */
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Where the chairs go, in the table's own coordinates (origin = its centre). */
export function seatPoints(shape: TableShape, w: number, h: number, seats: number): [number, number][] {
  const n = clamp(Math.round(seats), 0, 24);
  const off = 12;
  if (shape === "round") return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2 + (n === 2 ? Math.PI / 2 : 0);
    return [r2(Math.cos(a) * (w / 2 + off)), r2(Math.sin(a) * (h / 2 + off))] as [number, number];
  });
  // rectangular tables: chairs along the two long sides; from eight seats up, one at each end too
  const flat = w >= h;
  const long = flat ? w : h;
  const short = flat ? h : w;
  const ends = shape !== "booth" && n >= 8 ? 2 : 0;
  const a = Math.ceil((n - ends) / 2);
  const b = n - ends - a;
  const pts: [number, number][] = [];
  const row = (count: number, side: -1 | 1) => {
    for (let i = 0; i < count; i++) pts.push([(long * (i + 0.5)) / count - long / 2, side * (short / 2 + off)]);
  };
  row(a, -1);
  row(b, 1);
  if (ends) pts.push([-(long / 2 + off), 0], [long / 2 + off, 0]);
  return flat ? pts : pts.map(([x, y]) => [y, x]);
}

/** One table (chairs + top) drawn around the origin. `look` picks the state colours. */
export function TableGlyph({ shape, w, h, seats, look }: { shape: TableShape; w: number; h: number; seats: number; look: TableLook }) {
  const L = looks[look];
  const body: CSSProperties = { ...PAINT, fill: L.body, stroke: L.stroke, strokeOpacity: L.strokeOpacity };
  const r = Math.min(16, Math.min(w, h) * 0.24);
  return (
    <>
      {shape === "booth" && <rect x={-w / 2 - 7} y={-h / 2 - 20} width={w + 14} height={h * 0.7 + 20} rx={18} style={{ ...PAINT, fill: L.seat, fillOpacity: L.seatOpacity * 0.45 }} />}
      {seatPoints(shape, w, h, seats).map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={7.5} style={{ ...PAINT, fill: L.seat, fillOpacity: L.seatOpacity }} />
      ))}
      {shape === "round" ? <ellipse rx={w / 2} ry={h / 2} strokeWidth={4} strokeDasharray={L.dash} style={body} /> : <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={r} strokeWidth={4} strokeDasharray={L.dash} style={body} />}
      {look === "blocked" && <path d={`M${-w / 4} ${-h / 4} L${w / 4} ${h / 4} M${w / 4} ${-h / 4} L${-w / 4} ${h / 4}`} stroke="var(--fg)" strokeOpacity={0.3} strokeWidth={4} strokeLinecap="round" />}
    </>
  );
}

/* ───────────────────────────── decor drawing ───────────────────────────── */

/** One piece of decor drawn around the origin (walls, bar, door, windows, plants, fireplace, stairs). */
export function DecorGlyph({ kind, w, h }: { kind: FloorDecor["kind"]; w: number; h: number }) {
  const x = -w / 2;
  const y = -h / 2;
  switch (kind) {
    case "wall":
      return <rect x={x} y={y} width={w} height={h} rx={3} fill="var(--fg)" fillOpacity={0.72} />;
    case "window":
      return <rect x={x} y={y} width={w} height={h} rx={Math.min(w, h) / 2} fill="var(--c-neon-blue)" fillOpacity={0.55} stroke="var(--fg)" strokeOpacity={0.3} strokeWidth={1.5} />;
    case "bar":
      return (
        <>
          <rect x={x} y={y} width={w} height={h} rx={14} fill="var(--fg)" fillOpacity={0.14} stroke="var(--fg)" strokeOpacity={0.4} strokeWidth={2.5} />
          <rect x={x + 9} y={y + 9} width={Math.max(0, w - 18)} height={Math.max(0, h - 18)} rx={8} fill="none" stroke="var(--fg)" strokeOpacity={0.18} strokeWidth={2} />
        </>
      );
    case "door": {
      const long = Math.max(w, h);
      // the leaf swings into the room from one end of the opening
      const arc = h >= w ? `M${w / 2} ${-h / 2} A${long} ${long} 0 0 1 ${w / 2 + long} ${h / 2} L${w / 2} ${h / 2}` : `M${-w / 2} ${h / 2} A${long} ${long} 0 0 1 ${w / 2} ${h / 2 + long} L${w / 2} ${h / 2}`;
      return (
        <>
          <path d={arc} fill="var(--accent-2)" fillOpacity={0.12} stroke="var(--fg)" strokeOpacity={0.3} strokeWidth={2} strokeDasharray="5 6" />
          <rect x={x} y={y} width={w} height={h} rx={3} fill="var(--accent-2)" />
        </>
      );
    }
    case "plant": {
      const r = Math.min(w, h) / 2;
      return (
        <g fill="color-mix(in oklab, var(--c-forest) 45%, var(--c-sage))">
          <circle r={r * 0.62} />
          {[0, 72, 144, 216, 288].map((a) => (
            <circle key={a} cx={r2(Math.cos((a * Math.PI) / 180) * r * 0.6)} cy={r2(Math.sin((a * Math.PI) / 180) * r * 0.6)} r={r * 0.42} fillOpacity={0.8} />
          ))}
        </g>
      );
    }
    case "fireplace": {
      const s = Math.min(w, h) / 24;
      return (
        <>
          <rect x={x} y={y} width={w} height={h} rx={6} fill="var(--fg)" fillOpacity={0.22} stroke="var(--fg)" strokeOpacity={0.4} strokeWidth={2} />
          <path transform={`scale(${s}) translate(-12 -12.5)`} d="M12 21a6 6 0 0 0 6-6c0-3.5-2.5-5-3-8-2 1-3 3-3 4.5C10.5 10 10 8 10 6.5 7.5 8.5 6 11.5 6 15a6 6 0 0 0 6 6Z" fill="var(--c-tomato)" />
        </>
      );
    }
    case "stairs": {
      const flat = w >= h;
      const n = Math.max(2, Math.round((flat ? w : h) / 16));
      return (
        <g stroke="var(--fg)" strokeOpacity={0.4} strokeWidth={2}>
          <rect x={x} y={y} width={w} height={h} rx={4} fill="var(--fg)" fillOpacity={0.06} />
          {Array.from({ length: n - 1 }, (_, i) => {
            const p = ((i + 1) / n) * (flat ? w : h);
            return flat ? <path key={i} d={`M${x + p} ${y} V${y + h}`} /> : <path key={i} d={`M${x} ${y + p} H${x + w}`} />;
          })}
        </g>
      );
    }
    default:
      return null;
  }
}

/* ───────────────────────────── the plan ───────────────────────────── */

type Box = { x: number; y: number; w: number; h: number };

export function FloorPlan({ floor, tables, state, selected = [], onSelect, locale, compact = false, className, dimmed = [], sub, orient = "landscape" }: FloorPlanProps) {
  const words = planWords[locale];
  const still = useReducedMotion();
  // the entrance is staggered once; later state changes spring at once
  const entering = useRef(true);
  useEffect(() => {
    entering.current = false;
  }, []);
  const wrap = useRef<HTMLDivElement>(null);
  const [px, setPx] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => setPx(el.clientWidth || null);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const W = floor.width;
  const H = floor.height;
  const upright = orient === "auto" && px !== null && px < 560 && W > H * 1.15;
  const vw = upright ? H : W;
  const vh = upright ? W : H;
  const turn = upright ? -90 : 0;
  /** plan point → screen point (upright = the plan rotated a quarter turn, entrance side down) */
  const at = (x: number, y: number): [number, number] => (upright ? [y, W - x] : [x, y]);
  /** plan rectangle → its screen-space bounding box (right angles only matter here) */
  const box = (b: Box): Box => (upright ? { x: b.y, y: W - b.x - b.w, w: b.h, h: b.w } : b);

  // CSS pixels per plan unit; before the first measurement assume a phone
  const k = (px ?? 420) / vw;
  const tiny = clamp(11 / k, 15, 30);

  /** how far each table's tap area may grow without stealing taps from its neighbours */
  const pads = useMemo(() => {
    const out: Record<string, number> = {};
    for (const a of tables) {
      let nearest = 60;
      for (const b of tables) if (a !== b) nearest = Math.min(nearest, gap(a, b));
      out[a.id] = Math.max(0, nearest / 2 - 1);
    }
    return out;
  }, [tables]);

  const zoneBoxes = useMemo(() => {
    return floor.zones
      .map((z) => {
        const own = tables.filter((t) => t.zoneId === z.id);
        if (!own.length) return null;
        const x1 = Math.min(...own.map((t) => t.x)) - 26;
        const y1 = Math.min(...own.map((t) => t.y)) - 26;
        const x2 = Math.max(...own.map((t) => t.x + t.w)) + 26;
        const y2 = Math.max(...own.map((t) => t.y + t.h)) + 26;
        return { zone: z, b: { x: Math.max(4, x1), y: Math.max(4, y1), w: Math.min(W - 4, x2) - Math.max(4, x1), h: Math.min(H - 4, y2) - Math.max(4, y1) } };
      })
      .filter((z): z is { zone: FloorZone; b: Box } => !!z);
  }, [floor.zones, tables, W, H]);

  const picked = new Set(selected);
  const faded = new Set(dimmed);
  const stateWord: Record<TableState, string> = { free: words.free, soon: words.soon, taken: words.taken, blocked: words.blocked };
  const key = (e: KeyboardEvent, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect?.(id);
    }
  };

  const decorText = (d: FloorDecor): string => pick(d.text, locale) || (d.kind in words.decor ? words.decor[d.kind as keyof typeof words.decor] : "");

  return (
    <div ref={wrap} className={cx("relative w-full select-none", className)}>
      <svg
        viewBox={`0 0 ${vw} ${vh}`}
        width="100%"
        role={onSelect ? "group" : "img"}
        aria-label={words.label}
        style={{ display: "block", height: "auto", aspectRatio: `${vw} / ${vh}`, touchAction: "manipulation", overflow: "visible", fontFamily: "var(--font-sans)" }}
      >
        {/* zones: a tinted patch behind their tables */}
        {zoneBoxes.map(({ zone, b }) => {
          const s = box(b);
          return <rect key={zone.id} x={s.x} y={s.y} width={s.w} height={s.h} rx={30} fill={`var(--c-${zone.accent})`} fillOpacity={0.16} stroke={`var(--c-${zone.accent})`} strokeOpacity={0.5} strokeWidth={2} strokeDasharray="1 7" strokeLinecap="round" />;
        })}

        {/* decor */}
        {floor.decor.map((d) => {
          const [cx0, cy0] = at(d.x + d.w / 2, d.y + d.h / 2);
          const rot = (d.rotation ?? 0) + turn;
          const s = box(d);
          const text = compact ? "" : decorText(d);
          let label: ReactNode = null;
          if (text && d.kind === "label") {
            label = (
              <text x={cx0} y={cy0} textAnchor="middle" dominantBaseline="central" fontSize={tiny} fontWeight={600} fill="var(--fg)" fillOpacity={0.6} letterSpacing="0.06em">
                {text.toUpperCase()}
              </text>
            );
          } else if (text && d.kind === "door") {
            // the name sits just inside the room, next to the opening
            const left = s.x + s.w / 2 < vw * 0.2;
            const right = s.x + s.w / 2 > vw * 0.8;
            const top = s.y + s.h / 2 < vh * 0.2;
            const tx = left ? s.x + s.w + 12 : right ? s.x - 12 : cx0;
            const ty = left || right ? cy0 : top ? s.y + s.h + tiny : s.y - tiny * 0.8;
            label = (
              <text x={tx} y={ty} textAnchor={left ? "start" : right ? "end" : "middle"} dominantBaseline="central" fontSize={tiny} fontWeight={600} fill="var(--fg)" fillOpacity={0.65} letterSpacing="0.06em">
                {text.toUpperCase()}
              </text>
            );
          } else if (text && d.kind === "bar") {
            const tall = s.h > s.w * 1.3;
            label = (
              <text x={cx0} y={cy0} transform={tall ? `rotate(-90 ${cx0} ${cy0})` : undefined} textAnchor="middle" dominantBaseline="central" fontSize={Math.min(tiny, Math.min(s.w, s.h) * 0.42)} fontWeight={700} fill="var(--fg)" fillOpacity={0.6} letterSpacing="0.1em">
                {text.toUpperCase()}
              </text>
            );
          }
          return (
            <g key={d.id} aria-hidden="true">
              {d.kind !== "label" && (
                <g transform={`translate(${cx0} ${cy0}) rotate(${rot})`}>
                  <DecorGlyph kind={d.kind} w={d.w} h={d.h} />
                </g>
              )}
              {label}
            </g>
          );
        })}

        {/* tables */}
        {tables.map((t, i) => {
          const st = state[t.id] ?? "blocked";
          const on = picked.has(t.id);
          const dim = faded.has(t.id) && !on;
          const [cx0, cy0] = at(t.x + t.w / 2, t.y + t.h / 2);
          const rot = (t.rotation ?? 0) + turn;
          const s = box(t);
          const pad = Math.min(pads[t.id] ?? 0, Math.max(0, (46 / k - Math.min(t.w, t.h)) / 2));
          const num = Math.min(clamp(18 / k, 24, 44), Math.min(t.w, t.h) * 0.56);
          const line2 = !compact && sub?.[t.id];
          const name = `${words.table.replace("{label}", t.label)}, ${t.seats} ${plural(t.seats, words.seats, locale)}, ${on ? words.selected : stateWord[st]}`;
          return (
            <g
              key={t.id}
              role={onSelect ? "button" : undefined}
              tabIndex={onSelect ? 0 : undefined}
              aria-pressed={onSelect ? on : undefined}
              aria-label={onSelect ? name : undefined}
              aria-hidden={onSelect ? undefined : true}
              onClick={onSelect ? () => onSelect(t.id) : undefined}
              onKeyDown={onSelect ? (e) => key(e, t.id) : undefined}
              className={onSelect ? "outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent" : undefined}
              style={{ cursor: onSelect ? "pointer" : undefined, opacity: dim ? 0.3 : 1, transition: `opacity .4s ${EASE}`, WebkitTapHighlightColor: "transparent" }}
            >
              {!onSelect && <title>{name}</title>}
              {onSelect && <rect x={s.x - pad} y={s.y - pad} width={s.w + pad * 2} height={s.h + pad * 2} fill="transparent" />}
              {/* a state change re-mounts this group, so the table springs into its new look */}
              <motion.g key={st} initial={still ? false : { scale: 0.82, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 380, damping: 24, delay: still || !entering.current ? 0 : Math.min(i * 0.018, 0.4) }} style={{ pointerEvents: "none" }}>
                <motion.g animate={{ scale: on ? 1.1 : 1 }} transition={still ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 13 }}>
                  <g transform={`translate(${cx0} ${cy0}) rotate(${rot})`}>
                    <TableGlyph shape={t.shape} w={t.w} h={t.h} seats={t.seats} look={on ? "selected" : st} />
                  </g>
                  <text x={cx0} y={cy0 - (line2 ? num * 0.3 : 0)} textAnchor="middle" dominantBaseline="central" fontSize={num} fontWeight={700} className="tnum" style={{ ...PAINT, fill: looks[on ? "selected" : st].text, fillOpacity: looks[on ? "selected" : st].textOpacity }}>
                    {t.label}
                  </text>
                  {line2 && (
                    <text x={cx0} y={cy0 + num * 0.52} textAnchor="middle" dominantBaseline="central" fontSize={Math.min(num * 0.5, 22)} fontWeight={600} style={{ ...PAINT, fill: looks[on ? "selected" : st].text, fillOpacity: looks[on ? "selected" : st].textOpacity * 0.85 }}>
                      {line2}
                    </text>
                  )}
                </motion.g>
              </motion.g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ───────────────────────────── legend ───────────────────────────── */

/** What the colours mean. `zones` adds the tinted areas' names. */
export function FloorLegend({ locale, show = ["free", "soon", "taken", "selected"], zones, className }: { locale: Locale; show?: TableLook[]; zones?: FloorZone[]; className?: string }) {
  const words = planWords[locale];
  return (
    <ul className={cx("flex flex-wrap items-center gap-x-4 gap-y-2 text-sm", className)}>
      {show.map((look) => (
        <li key={look} className="inline-flex items-center gap-2">
          <svg width="26" height="20" viewBox="-13 -10 26 20" aria-hidden="true">
            <rect x={-10} y={-7} width={20} height={14} rx={4} strokeWidth={2} strokeDasharray={looks[look].dash ? "4 3" : undefined} style={{ fill: looks[look].body, stroke: looks[look].stroke, strokeOpacity: looks[look].strokeOpacity }} />
          </svg>
          <span className="text-fg/80">{words[look]}</span>
        </li>
      ))}
      {zones?.map((z) => (
        <li key={z.id} className="inline-flex items-center gap-2">
          <span className="size-3 rounded-full" style={{ background: `var(--c-${z.accent})` }} />
          <span className="text-fg/80">{pick(z.name, locale)}</span>
        </li>
      ))}
    </ul>
  );
}
