"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type FormEvent, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { autoSized, freeSpot, minSeatsOf, nextLabel, resized, shapeFor, sizeFor } from "@/components/floor/logic";
import { DecorGlyph, TableGlyph } from "@/components/floor/plan";
import { Dots, Stepper } from "@/components/ui/controls";
import { Icon, type IconName } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { planWords, plural } from "@/lib/dict/reserve";
import { accents, type Accent, type FloorDecor, type FloorZone, type Settings, type TableShape } from "@/lib/types";
import { clamp, cx } from "@/lib/util";
import { savePlan } from "./actions";
import { AddTableSheet, seatsText, shapes, shapeWord } from "./add-table";

/**
 * The floor-plan editor, made for a finger.
 *   "Dodaj stolik" asks one thing — how many chairs — and draws the table at once; on "Dodaj" it
 *   lands in a free spot of its zone, selected, with the next number.
 *   A selected table shows big actions under the plan: + / − krzesło (the top is re-drawn for the
 *   new number unless the owner stretched it by hand), większy / mniejszy, obróć, kopia, numer,
 *   strefa, usuń (with "Cofnij"). Dragging moves it (10-unit grid), the round handle resizes it.
 * Nothing is written until "Zapisz układ" (the `savePlan` server action).
 */
export type ETable = { id: string; label: string; seats: number; minSeats?: number; zoneId: string; shape: TableShape; x: number; y: number; w: number; h: number; rotation?: number; active: boolean };
type Kind = "table" | "decor";
type Sel = { kind: Kind; id: string } | null;
type Box = { x: number; y: number; w: number; h: number };

const decorWord: Record<FloorDecor["kind"], string> = { wall: "Ściana", bar: "Bar", door: "Wejście", window: "Okno", plant: "Roślina", fireplace: "Kominek", stairs: "Schody", label: "Napis" };
const decorSize: Record<FloorDecor["kind"], [number, number]> = { wall: [200, 10], bar: [160, 50], door: [70, 10], window: [120, 8], plant: [36, 36], fireplace: [60, 40], stairs: [80, 60], label: [120, 30] };
const accentWord: Record<Accent, string> = { wine: "czerwony", saffron: "bursztynowy", forest: "zielony", tomato: "ceglasty", plum: "granatowy", ink: "grafitowy" };
const zooms = [1, 1.5, 2, 3];
const MAX_SEATS = 40;
const snap = (v: number, grid: number) => Math.round(v / grid) * grid;
const same = (s: TableShape) => s === "round" || s === "square";
/** two table tops on top of each other (touching edges do not count) */
const overlap = (a: Box, b: Box) => a.x < b.x + b.w - 2 && a.x + a.w - 2 > b.x && a.y < b.y + b.h - 2 && a.y + a.h - 2 > b.y;

export function Editor({ floor, tables, held = [] }: { floor: Settings["floor"]; tables: ETable[]; /** tables that still have guests coming: they cannot be removed */ held?: string[] }) {
  const router = useRouter();
  const toast = useToast();
  const still = useReducedMotion();
  const [T, setT] = useState<ETable[]>(tables);
  const [Z, setZ] = useState<FloorZone[]>(floor.zones);
  const [D, setD] = useState<FloorDecor[]>(floor.decor);
  const [sel, setSel] = useState<Sel>(null);
  const [sheet, setSheet] = useState<"item" | "zones" | "add" | "table" | "label" | "zone" | null>(null);
  const [zoom, setZoom] = useState(1);
  const [base, setBase] = useState(360);
  /** tables stretched by hand in this session: a new number of chairs leaves their size alone */
  const [byHand, setByHand] = useState<string[]>([]);
  /** the last removal, offered back for a few seconds */
  const [undo, setUndo] = useState<{ n: number; text: string; back: () => void } | null>(null);
  const [sure, setSure] = useState(false);
  /** the zone of the table added last: the next one probably goes there too */
  const [lastZone, setLastZone] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const W = floor.width;
  const H = floor.height;
  const saved = useMemo(() => JSON.stringify({ t: tables, z: floor.zones, d: floor.decor }), [tables, floor]);
  const dirty = JSON.stringify({ t: T, z: Z, d: D }) !== saved;
  const scroller = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: "move" | "size"; kind: Kind; id: string; sx: number; sy: number; orig: Box } | null>(null);
  /** tables added in this session pop in; the ones that were there do not */
  const [added, setAdded] = useState<string[]>([]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setBase(el.clientWidth || 360);
    measure();
    if (el.clientWidth < 640) setZoom(1.5);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // leaving with unsaved changes: the browser asks first
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  // after a save the server's version (rounded, clamped) becomes the starting point again
  useEffect(() => {
    setT(tables);
    setZ(floor.zones);
    setD(floor.decor);
    // only when the saved content itself changed (not on every background refresh of the panel)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);
  // "Cofnij" goes away by itself
  useEffect(() => {
    if (!undo) return;
    const id = setTimeout(() => setUndo(null), 8000);
    return () => clearTimeout(id);
  }, [undo]);
  useEffect(() => {
    if (!sure) return;
    const id = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(id);
  }, [sure]);

  const k = (base * zoom) / W; // CSS px per plan unit
  const table = sel?.kind === "table" ? T.find((t) => t.id === sel.id) : undefined;
  const decor = sel?.kind === "decor" ? D.find((d) => d.id === sel.id) : undefined;
  const item: (Box & { id: string }) | undefined = table ?? decor;
  const zoneName = (id: string) => Z.find((z) => z.id === id)?.name.pl ?? "—";
  const isAuto = (t: ETable) => !byHand.includes(t.id) && autoSized(t);
  const mark = (id: string, hand: boolean) => setByHand((list) => (hand ? (list.includes(id) ? list : [...list, id]) : list.filter((v) => v !== id)));

  const patchT = (id: string, p: Partial<ETable>) => setT((list) => list.map((t) => (t.id === id ? { ...t, ...p } : t)));
  const patchD = (id: string, p: Partial<FloorDecor>) => setD((list) => list.map((d) => (d.id === id ? { ...d, ...p } : d)));
  const patch = (kind: Kind, id: string, p: Partial<Box>) => (kind === "table" ? patchT(id, p) : patchD(id, p));

  /* ── finger on the plan: move and resize ── */
  const toUnits = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const down = (e: RPointerEvent<SVGElement>, kind: Kind, id: string, mode: "move" | "size") => {
    e.stopPropagation();
    const it = kind === "table" ? T.find((t) => t.id === id) : D.find((d) => d.id === id);
    if (!it) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toUnits(e);
    drag.current = { mode, kind, id, sx: p.x, sy: p.y, orig: { x: it.x, y: it.y, w: it.w, h: it.h } };
    setSel({ kind, id });
  };
  const move = (e: RPointerEvent<SVGElement>) => {
    const g = drag.current;
    if (!g) return;
    const p = toUnits(e);
    const dx = p.x - g.sx;
    const dy = p.y - g.sy;
    const grid = g.kind === "table" ? 10 : 5;
    if (g.mode === "move") return patch(g.kind, g.id, { x: clamp(snap(g.orig.x + dx, grid), 0, W - g.orig.w), y: clamp(snap(g.orig.y + dy, grid), 0, H - g.orig.h) });
    const least = g.kind === "table" ? 30 : 5;
    let w = clamp(snap(g.orig.w + dx, grid), least, W - g.orig.x);
    let h = clamp(snap(g.orig.h + dy, grid), least, H - g.orig.y);
    const t = g.kind === "table" ? T.find((x) => x.id === g.id) : undefined;
    if (t && same(t.shape)) w = h = Math.min(Math.max(w, h), W - g.orig.x, H - g.orig.y);
    if (t && (w !== t.w || h !== t.h)) mark(t.id, true);
    patch(g.kind, g.id, { w, h });
  };
  const up = () => {
    drag.current = null;
  };

  /** bring a thing into the visible part of the plan (it may be zoomed in) */
  const reveal = (b: Box) =>
    requestAnimationFrame(() => {
      const el = scroller.current;
      if (!el) return;
      const px = el.scrollWidth / W;
      el.scrollTo({ left: (b.x + b.w / 2) * px - el.clientWidth / 2, top: (b.y + b.h / 2) * px - el.clientHeight / 2, behavior: still ? "auto" : "smooth" });
    });
  /** the middle of what is on screen right now, in plan units */
  const viewCentre = () => {
    const el = scroller.current;
    if (!el || !el.scrollWidth) return { x: W / 2, y: H / 2 };
    const px = el.scrollWidth / W;
    return { x: (el.scrollLeft + el.clientWidth / 2) / px, y: (el.scrollTop + el.clientHeight / 2) / px };
  };

  const zoneBoxes = useMemo(
    () =>
      Z.map((z) => {
        const own = T.filter((t) => t.zoneId === z.id);
        if (!own.length) return null;
        const x1 = Math.max(4, Math.min(...own.map((t) => t.x)) - 26);
        const y1 = Math.max(4, Math.min(...own.map((t) => t.y)) - 26);
        const x2 = Math.min(W - 4, Math.max(...own.map((t) => t.x + t.w)) + 26);
        const y2 = Math.min(H - 4, Math.max(...own.map((t) => t.y + t.h)) + 26);
        return { zone: z, b: { x: x1, y: y1, w: x2 - x1, h: y2 - y1 } };
      }).filter((z): z is { zone: FloorZone; b: Box } => !!z),
    [Z, T, W, H],
  );

  /** tables standing on another one: id → the label of the table underneath */
  const clashes = useMemo(() => {
    const out = new Map<string, string>();
    T.forEach((a, i) =>
      T.slice(i + 1).forEach((b) => {
        if (!overlap(a, b)) return;
        if (!out.has(a.id)) out.set(a.id, b.label);
        if (!out.has(b.id)) out.set(b.id, a.label);
      }),
    );
    return out;
  }, [T]);

  /* ── adding, copying, removing ── */
  /**
   * Everything a new table must stand clear of: tables, walls, the bar, the swing of a door.
   * `margin` is the room left between two tables (chairs included); decor needs less, so its box
   * is shrunk by the difference, but never so far that a table could stand on it.
   */
  const obstacles = (margin: number, except?: string): Box[] => {
    const out: Box[] = T.filter((t) => t.id !== except).map((t) => ({ x: t.x, y: t.y, w: t.w, h: t.h }));
    const less = Math.min(16, margin - 4);
    for (const d of D) {
      if (d.kind === "label") continue;
      out.push({ x: d.x + less, y: d.y + less, w: d.w - less * 2, h: d.h - less * 2 });
      if (d.kind === "door") {
        const long = Math.max(d.w, d.h);
        out.push(d.h >= d.w ? { x: d.x + d.w, y: d.y, w: long - less * 2, h: long } : { x: d.x, y: d.y + d.h, w: long, h: long - less * 2 });
      }
    }
    return out;
  };
  /**
   * Where a w × h table can stand: the free spot nearest to `near`, lying either way, with as much
   * room around it as the plan still has. A spot inside `home` (the table's zone) wins over a roomier
   * one elsewhere; `away` = the zone is full and it stands outside it, `tight` = the whole room is
   * full and it had to go on top of others.
   */
  const spot = (w: number, h: number, near: { x: number; y: number }, home?: Box): Box & { tight?: boolean; away?: boolean } => {
    const far = (o: Box) => (o.x + o.w / 2 - near.x) ** 2 + (o.y + o.h / 2 - near.y) ** 2;
    const inside = (o: Box) => !home || (o.x + o.w / 2 > home.x - 50 && o.x + o.w / 2 < home.x + home.w + 50 && o.y + o.h / 2 > home.y - 50 && o.y + o.h / 2 < home.y + home.h + 50);
    let other: Box | null = null;
    for (const margin of [40, 30, 20, 12]) {
      const taken = obstacles(margin);
      const flat = freeSpot(taken, w, h, W, H, near, margin);
      const turned = w === h ? null : freeSpot(taken, h, w, W, H, near, margin);
      const options = [flat && { ...flat, w, h }, turned && { ...turned, w: h, h: w }].filter((o): o is Box => !!o).sort((p, q) => far(p) - far(q));
      const here = options.find(inside);
      if (here) return here;
      other ??= options[0] ?? null;
    }
    if (other) return { ...other, away: true };
    // nowhere: a little aside from the middle, so a copy never hides its original
    return { x: clamp(snap(near.x - w / 2 + 30, 10), 0, W - w), y: clamp(snap(near.y - h / 2 + 30, 10), 0, H - h), w, h, tight: true };
  };
  /** a table that grew may now stand on a neighbour: slide it to a clear place close by, if there is one */
  const settle = (id: string, { x, y, w, h }: Box): Box => {
    if (!T.some((t) => t.id !== id && overlap({ x, y, w, h }, t))) return { x, y, w, h };
    for (const margin of [20, 12]) {
      const at = freeSpot(obstacles(margin, id), w, h, W, H, { x: x + w / 2, y: y + h / 2 }, margin);
      if (at && Math.hypot(at.x - x, at.y - y) <= 120) return { ...at, w, h };
    }
    return { x, y, w, h };
  };
  const newId = (label: string) => {
    const baseId = `t${label.toLowerCase().replace(/[^a-z0-9]/g, "") || "x"}`;
    let id = baseId;
    for (let i = 2; T.some((t) => t.id === id); i++) id = `${baseId}-${i}`;
    return id;
  };
  const place = (t: ETable) => {
    setT((list) => [...list, t]);
    setAdded((list) => [...list, t.id]);
    setSel({ kind: "table", id: t.id });
    setSheet(null);
    reveal(t);
    // …and its actions: the page scrolls just far enough to show them above the save bar
    setTimeout(() => panel.current?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" }), 80);
  };
  const addTable = ({ seats, shape, zoneId }: { seats: number; shape: TableShape; zoneId: string }) => {
    const label = nextLabel(T);
    const size = sizeFor(seats, shape);
    // next to the other tables of its zone; an empty zone starts in the middle of what is on screen
    const home = zoneBoxes.find((z) => z.zone.id === zoneId)?.b;
    const { tight, away, ...at } = spot(size.w, size.h, home ? { x: home.x + home.w / 2, y: home.y + home.h / 2 } : viewCentre(), home);
    place({ id: newId(label), label, seats, zoneId, shape, ...at, active: true });
    setLastZone(zoneId);
    if (tight) toast(`Sala jest pełna — stolik ${label} stoi na innych. Przesuń go palcem.`, { icon: "info" });
    else if (away) toast(`W strefie „${zoneName(zoneId)}” nie ma już miejsca — stolik ${label} stoi obok.`, { icon: "info" });
    else toast(`Stolik ${label} dodany · ${seatsText(seats)}`, { icon: "check" });
  };
  const duplicate = (from: ETable) => {
    const label = nextLabel(T);
    const at = spot(from.w, from.h, { x: from.x + from.w / 2, y: from.y + from.h / 2 }, zoneBoxes.find((z) => z.zone.id === from.zoneId)?.b);
    const copy: ETable = { ...from, id: newId(label), label, x: at.x, y: at.y, w: at.w, h: at.h };
    if (byHand.includes(from.id)) mark(copy.id, true);
    place(copy);
    if (at.tight) toast(`Sala jest pełna — kopia (stolik ${label}) stoi na innych. Przesuń ją palcem.`, { icon: "info" });
    else toast(`Kopia: stolik ${label}`, { icon: "copy" });
  };
  const addDecor = (kind: FloorDecor["kind"]) => {
    const [w, h] = decorSize[kind];
    const c = viewCentre();
    const d: FloorDecor = { id: `d-${Date.now().toString(36)}`, kind, x: clamp(snap(c.x - w / 2, 5), 0, W - w), y: clamp(snap(c.y - h / 2, 5), 0, H - h), w, h, ...(kind === "label" ? { text: { pl: "Napis" } } : {}) };
    setD((list) => [...list, d]);
    setSel({ kind: "decor", id: d.id });
    setSheet(kind === "label" ? "item" : null);
  };
  const removeSel = () => {
    if (table) {
      if (held.includes(table.id)) return void toast(`Stolik ${table.label} ma jeszcze rezerwacje — najpierw przenieś je na inny stolik.`, { tone: "bad" });
      const index = T.indexOf(table);
      setT((list) => list.filter((t) => t.id !== table.id));
      setUndo({
        n: Date.now(),
        text: `Stolik ${table.label} usunięty`,
        back: () => {
          setT((list) => (list.some((t) => t.id === table.id) ? list : [...list.slice(0, index), table, ...list.slice(index)]));
          setSel({ kind: "table", id: table.id });
          reveal(table);
        },
      });
    } else if (decor) {
      const index = D.indexOf(decor);
      setD((list) => list.filter((d) => d.id !== decor.id));
      setUndo({
        n: Date.now(),
        text: `${decorWord[decor.kind]}: usunięto`,
        back: () => {
          setD((list) => (list.some((d) => d.id === decor.id) ? list : [...list.slice(0, index), decor, ...list.slice(index)]));
          setSel({ kind: "decor", id: decor.id });
        },
      });
    } else return;
    setSel(null);
    setSheet(null);
  };

  /* ── changing the selected table ── */
  /** a new number of chairs: the top is re-drawn for it unless the owner sized this table by hand */
  const seat = (t: ETable, seats: number) => {
    const n = clamp(seats, 1, MAX_SEATS);
    if (n === t.seats) return;
    const p: Partial<ETable> = { seats: n, minSeats: t.minSeats && t.minSeats > n ? n : t.minSeats };
    if (isAuto(t)) {
      // the shape follows the number too, as long as it was the one we would have suggested
      const shape = t.shape === shapeFor(t.seats) ? shapeFor(n) : t.shape;
      // grown onto a neighbour? slide to a clear place right next to it, if there is one
      Object.assign(p, { shape }, settle(t.id, resized(t, sizeFor(n, shape), W, H)));
    }
    patchT(t.id, p);
  };
  const reshape = (t: ETable, shape: TableShape) => {
    if (isAuto(t)) return patchT(t.id, { shape, ...settle(t.id, resized(t, sizeFor(t.seats, shape), W, H)) });
    const side = Math.max(t.w, t.h);
    patchT(t.id, { shape, ...(same(shape) ? resized(t, { w: side, h: side }, W, H) : {}) });
  };
  /** back to the size the chairs give */
  const fit = (t: ETable) => {
    mark(t.id, false);
    patchT(t.id, resized(t, sizeFor(t.seats, t.shape), W, H));
  };
  /** one step bigger or smaller around the same centre */
  const scale = (t: ETable, f: number) => {
    const next = (v: number) => clamp(f > 1 ? Math.max(v + 10, snap(v * f, 10)) : Math.min(v - 10, snap(v * f, 10)), 40, 600);
    const side = next(Math.max(t.w, t.h));
    const size = same(t.shape) ? { w: side, h: side } : { w: next(t.w), h: next(t.h) };
    // resized() keeps the way the table lies, so hand it the long side first
    mark(t.id, true);
    patchT(t.id, resized(t, { w: Math.max(size.w, size.h), h: Math.min(size.w, size.h) }, W, H));
  };
  const resize = (t: ETable, p: { w?: number; h?: number }) => {
    mark(t.id, true);
    patchT(t.id, same(t.shape) ? { w: p.w ?? p.h, h: p.w ?? p.h } : p);
  };
  /** a quarter turn = swap the sides; in between, 45° */
  const rotate = () => {
    if (!item || !sel) return;
    const rot = (table?.rotation ?? decor?.rotation ?? 0) % 90;
    if (rot === 0) return sel.kind === "table" ? patchT(item.id, { rotation: 45 }) : patchD(item.id, { rotation: 45 });
    const cx0 = item.x + item.w / 2;
    const cy0 = item.y + item.h / 2;
    const p = { rotation: undefined, w: item.h, h: item.w, x: clamp(snap(cx0 - item.h / 2, 5), 0, W - item.h), y: clamp(snap(cy0 - item.w / 2, 5), 0, H - item.w) };
    return sel.kind === "table" ? patchT(item.id, p) : patchD(item.id, p);
  };

  const save = () =>
    start(async () => {
      const r = await savePlan({ width: W, height: H, zones: Z, decor: D, tables: T });
      if (r.error) return void toast(r.error, { tone: "bad" });
      toast(r.ok ?? "Zapisane", { icon: "check" });
      setUndo(null);
      router.refresh();
    });
  const reset = () => {
    if (!sure) return setSure(true);
    setT(tables);
    setZ(floor.zones);
    setD(floor.decor);
    setSel(null);
    setUndo(null);
    setSure(false);
  };

  const handle = 15 / k;

  return (
    <div className="space-y-3">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" onClick={() => setSheet("table")}>
          <Icon name="plus" size={20} /> Dodaj stolik
        </button>
        <button type="button" className="btn btn-sm btn-soft" onClick={() => setSheet("add")}>
          <Icon name="plus" size={18} /> Element sali
        </button>
        <button type="button" className="btn btn-sm btn-soft" onClick={() => setSheet("zones")}>
          <Icon name="grid" size={18} /> Strefy
        </button>
        <div className="ml-auto flex items-center gap-1 rounded-full bg-fg/8 p-1">
          <button type="button" className="grid size-10 place-items-center rounded-full disabled:opacity-40" aria-label="Pomniejsz widok" disabled={zoom === zooms[0]} onClick={() => setZoom(zooms[Math.max(0, zooms.indexOf(zoom) - 1)])}>
            <Icon name="minus" size={18} />
          </button>
          <span className="tnum w-12 text-center text-sm font-semibold">{Math.round(zoom * 100)}%</span>
          <button type="button" className="grid size-10 place-items-center rounded-full disabled:opacity-40" aria-label="Powiększ widok" disabled={zoom === zooms[zooms.length - 1]} onClick={() => setZoom(zooms[Math.min(zooms.length - 1, zooms.indexOf(zoom) + 1)])}>
            <Icon name="plus" size={18} />
          </button>
        </div>
      </div>

      {/* canvas */}
      <div ref={scroller} className={cx("overflow-auto overscroll-contain rounded-[1.75rem] border border-line bg-card", zoom > 1 && "max-h-[52dvh] sm:max-h-[68vh]")}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} style={{ display: "block", width: `${zoom * 100}%`, height: "auto", aspectRatio: `${W} / ${H}`, fontFamily: "var(--font-sans)" }} className="select-none" onPointerDown={() => setSel(null)} role="application" aria-label="Edytor planu sali">
          <defs>
            <pattern id="floor-grid" width={20} height={20} patternUnits="userSpaceOnUse">
              <circle cx={10} cy={10} r={1.3} fill="var(--fg)" fillOpacity={0.16} />
            </pattern>
          </defs>
          <rect width={W} height={H} fill="url(#floor-grid)" />
          {zoneBoxes.map(({ zone, b }) => (
            <g key={zone.id} pointerEvents="none">
              <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={30} fill={`var(--c-${zone.accent})`} fillOpacity={0.14} stroke={`var(--c-${zone.accent})`} strokeOpacity={0.5} strokeWidth={2} strokeDasharray="1 7" strokeLinecap="round" />
              <text x={b.x + 16} y={b.y > 26 ? b.y - 8 : b.y + b.h + 18} fontSize={clamp(11 / k, 12, 26)} fontWeight={700} fill={`var(--c-${zone.accent})`} letterSpacing="0.04em">
                {(zone.name.pl ?? zone.id).toUpperCase()}
              </text>
            </g>
          ))}
          {D.map((d) => {
            const on = sel?.kind === "decor" && sel.id === d.id;
            return (
              <g key={d.id} style={{ touchAction: "none", cursor: "grab" }} onPointerDown={(e) => down(e, "decor", d.id, "move")} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
                {/* thin walls and windows still need a finger-sized grip */}
                <rect x={d.x - Math.max(0, (24 / k - d.w) / 2)} y={d.y - Math.max(0, (24 / k - d.h) / 2)} width={Math.max(d.w, 24 / k)} height={Math.max(d.h, 24 / k)} fill="transparent" />
                {d.kind === "label" ? (
                  <text x={d.x + d.w / 2} y={d.y + d.h / 2} textAnchor="middle" dominantBaseline="central" fontSize={clamp(11 / k, 15, 30)} fontWeight={600} fill="var(--fg)" fillOpacity={0.7} letterSpacing="0.06em">
                    {(d.text?.pl ?? "Napis").toUpperCase()}
                  </text>
                ) : (
                  <g transform={`translate(${d.x + d.w / 2} ${d.y + d.h / 2}) rotate(${d.rotation ?? 0})`}>
                    <DecorGlyph kind={d.kind} w={d.w} h={d.h} />
                  </g>
                )}
                {on && <rect x={d.x - 5} y={d.y - 5} width={d.w + 10} height={d.h + 10} rx={8} fill="none" stroke="var(--accent)" strokeWidth={2.5 / k} strokeDasharray={`${6 / k} ${5 / k}`} />}
              </g>
            );
          })}
          {T.map((t) => {
            const on = sel?.kind === "table" && sel.id === t.id;
            const num = Math.min(clamp(16 / k, 22, 44), Math.min(t.w, t.h) * 0.56);
            // a finger needs 44 px to grab a table, however far the plan is zoomed out
            const grip = Math.max(8, (44 / k - Math.min(t.w, t.h)) / 2);
            return (
              <g key={t.id} style={{ touchAction: "none", cursor: "grab", opacity: t.active ? 1 : 0.45 }} onPointerDown={(e) => down(e, "table", t.id, "move")} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
                <rect x={t.x - grip} y={t.y - grip} width={t.w + grip * 2} height={t.h + grip * 2} fill="transparent" />
                {clashes.has(t.id) && <rect x={t.x - 7} y={t.y - 7} width={t.w + 14} height={t.h + 14} rx={16} fill="none" stroke="var(--c-bad)" strokeWidth={3 / k} strokeDasharray={`${7 / k} ${5 / k}`} pointerEvents="none" />}
                <motion.g initial={added.includes(t.id) && !still ? { scale: 0.5, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 420, damping: 20 }} style={{ pointerEvents: "none" }}>
                  <g transform={`translate(${t.x + t.w / 2} ${t.y + t.h / 2}) rotate(${t.rotation ?? 0})`}>
                    <TableGlyph shape={t.shape} w={t.w} h={t.h} seats={t.seats} look={on ? "selected" : "free"} />
                  </g>
                  <text x={t.x + t.w / 2} y={t.y + t.h / 2} textAnchor="middle" dominantBaseline="central" fontSize={num} fontWeight={700} fill={on ? "var(--on-accent)" : "var(--fg)"} className="tnum">
                    {t.label}
                  </text>
                </motion.g>
              </g>
            );
          })}
          {item && sel && (
            <g style={{ touchAction: "none", cursor: "nwse-resize" }} onPointerDown={(e) => down(e, sel.kind, sel.id, "size")} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label="Zmień rozmiar">
              <circle cx={item.x + item.w + 4} cy={item.y + item.h + 4} r={Math.max(handle, 22 / k)} fill="transparent" />
              <circle cx={item.x + item.w + 4} cy={item.y + item.h + 4} r={handle} fill="var(--fg)" stroke="var(--bg)" strokeWidth={3 / k} />
            </g>
          )}
        </svg>
      </div>

      {/* what is selected, and what can be done with it */}
      <div ref={panel} className="scroll-mb-48 rounded-3xl bg-card p-3 shadow-[0_1px_0_var(--line)] lg:scroll-mb-28">
        {table ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="display tnum grid size-12 shrink-0 place-items-center rounded-2xl bg-accent text-2xl leading-none text-on-accent">{table.label}</span>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate font-semibold">Stolik {table.label}</p>
                <p className="truncate text-sm text-muted">
                  {shapeWord[table.shape]} · {zoneName(table.zoneId)}
                  {!table.active && " · wyłączony"}
                </p>
              </div>
              <button type="button" aria-label="Odznacz stolik" className="grid size-11 shrink-0 place-items-center rounded-full bg-fg/8 transition-transform duration-150 active:scale-90" onClick={() => setSel(null)}>
                <Icon name="x" size={18} />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-soft min-w-0 flex-1 !px-2" disabled={table.seats <= 1} onClick={() => seat(table, table.seats - 1)}>
                <Icon name="minus" size={18} /> krzesło
              </button>
              <p className="w-[4.5rem] shrink-0 text-center leading-none" aria-live="polite">
                <span className="display tnum block text-[2.3rem] leading-none">{table.seats}</span>
                <span className="mt-0.5 block text-xs font-semibold text-muted">{plural(table.seats, planWords.pl.seats, "pl")}</span>
              </p>
              <button type="button" className="btn min-w-0 flex-1 !px-2" disabled={table.seats >= MAX_SEATS} onClick={() => seat(table, table.seats + 1)}>
                <Icon name="plus" size={18} /> krzesło
              </button>
            </div>
            {clashes.has(table.id) && (
              <p className="flex items-center gap-2 rounded-2xl bg-bad/10 px-3 py-2.5 text-[0.95rem] font-semibold text-bad" role="status">
                <Icon name="info" size={18} className="shrink-0" /> Stoi na stoliku {clashes.get(table.id)} — przesuń go palcem.
              </p>
            )}
            {!isAuto(table) && (
              <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-sm text-muted">
                Rozmiar ustawiony ręcznie — krzesła go nie zmienią.
                <button type="button" className="min-h-11 font-semibold text-accent underline underline-offset-4" onClick={() => fit(table)}>
                  Dopasuj do krzeseł
                </button>
              </p>
            )}

            <div className="grid grid-cols-4 gap-1.5">
              <Tile icon="expand" label="Powiększ" onClick={() => scale(table, 1.15)} />
              <Tile icon="shrink" label="Zmniejsz" onClick={() => scale(table, 1 / 1.15)} />
              <Tile icon="rotate" label="Obróć" onClick={rotate} />
              <Tile icon="copy" label="Kopia" onClick={() => duplicate(table)} />
              <Tile icon="edit" label="Numer" onClick={() => setSheet("label")} />
              <Tile icon="grid" label="Strefa" onClick={() => setSheet("zone")} />
              <Tile icon="settings" label="Opcje" onClick={() => setSheet("item")} />
              <Tile icon="trash" label="Usuń" danger onClick={removeSel} />
            </div>
          </div>
        ) : decor ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <p className="min-w-0 flex-1 truncate px-1 font-semibold">{decorWord[decor.kind]}</p>
              <button type="button" aria-label="Odznacz" className="grid size-11 shrink-0 place-items-center rounded-full bg-fg/8 transition-transform duration-150 active:scale-90" onClick={() => setSel(null)}>
                <Icon name="x" size={18} />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <Tile icon="edit" label="Edytuj" onClick={() => setSheet("item")} />
              <Tile icon="rotate" label="Obróć" onClick={rotate} />
              <Tile icon="trash" label="Usuń" danger onClick={removeSel} />
            </div>
          </div>
        ) : (
          <p className="flex items-center gap-2.5 px-1 py-2 text-muted">
            <Icon name="info" size={20} className="shrink-0" /> Dotknij stolika, żeby go zaznaczyć. Przeciągnij, żeby przesunąć; kółko w rogu zmienia rozmiar.
          </p>
        )}
      </div>

      {/* undo + save: above the panel's tab bar */}
      {(dirty || undo) && (
        <div className="sticky bottom-[calc(5.1rem+env(safe-area-inset-bottom))] z-20 space-y-2 lg:bottom-4">
          <AnimatePresence>
            {undo && (
              <motion.div key={undo.n} role="status" data-theme="ink" className="flex items-center gap-3 rounded-[1.4rem] bg-bg py-1.5 pl-4 pr-1.5 text-fg shadow-[0_14px_30px_-16px_rgb(0_0_0/0.6)]" initial={still ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={{ type: "spring", stiffness: 460, damping: 32 }}>
                <Icon name="trash" size={18} className="shrink-0 opacity-70" />
                <span className="min-w-0 flex-1 font-semibold">{undo.text}</span>
                <button
                  type="button"
                  className="btn btn-sm min-h-11"
                  onClick={() => {
                    undo.back();
                    setUndo(null);
                  }}
                >
                  Cofnij
                </button>
              </motion.div>
            )}
          </AnimatePresence>
          {dirty && (
            <div className="glass flex items-center gap-2 rounded-[1.6rem] p-1.5">
              <button type="button" className="btn btn-lg min-w-0 flex-1" onClick={save} disabled={busy}>
                {busy ? <Dots /> : "Zapisz układ"}
              </button>
              <button type="button" className="btn btn-lg btn-ghost !px-5" onClick={reset} disabled={busy}>
                {sure ? "Na pewno?" : "Odrzuć"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* a new table: chairs → sketch */}
      <AddTableSheet open={sheet === "table"} onClose={() => setSheet(null)} zones={Z} zoneId={table?.zoneId ?? (lastZone && Z.some((z) => z.id === lastZone) ? lastZone : Z[0].id)} label={nextLabel(T)} onAdd={addTable} />

      {/* number */}
      <LabelSheet open={sheet === "label" && !!table} table={table} taken={T.filter((t) => t.id !== table?.id).map((t) => t.label.trim().toLowerCase())} onClose={() => setSheet(null)} onSave={(label) => table && patchT(table.id, { label })} />

      {/* zone */}
      <Sheet open={sheet === "zone" && !!table} onClose={() => setSheet(null)} title={table ? `Strefa stolika ${table.label}` : undefined} size="sm">
        {table && (
          <div className="grid gap-2 pb-2">
            {Z.map((z) => {
              const on = z.id === table.zoneId;
              return (
                <button
                  key={z.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    patchT(table.id, { zoneId: z.id });
                    setSheet(null);
                  }}
                  className={cx("flex min-h-14 items-center gap-3 rounded-2xl px-4 text-left font-semibold transition-transform duration-150 active:scale-[0.98]", on ? "bg-accent text-on-accent" : "bg-fg/[0.06]")}
                >
                  <span className="size-4 shrink-0 rounded-full ring-2 ring-fg/15" style={{ background: `var(--c-${z.accent})` }} />
                  <span className="min-w-0 flex-1 truncate">{z.name.pl ?? z.id}</span>
                  {on && <Icon name="check" size={20} />}
                </button>
              );
            })}
          </div>
        )}
      </Sheet>

      {/* everything else about the selected thing */}
      <Sheet open={sheet === "item" && !!item} onClose={() => setSheet(null)} title={table ? `Stolik ${table.label}` : decor ? decorWord[decor.kind] : undefined}>
        {table && (
          <div className="space-y-4 pb-2">
            <Line label="Miejsca" hint={isAuto(table) ? "rozmiar stolika idzie za liczbą krzeseł" : "rozmiar ustawiony ręcznie"}>
              <Stepper value={table.seats} min={1} max={MAX_SEATS} onChange={(n) => seat(table, n)} />
            </Line>
            <Line label="Od ilu osób" hint={table.minSeats ? "ustawione ręcznie" : "automatycznie: miejsca − 2"}>
              <Stepper value={minSeatsOf(table)} min={1} max={table.seats} onChange={(n) => patchT(table.id, { minSeats: n === Math.max(1, table.seats - 2) ? undefined : n })} />
            </Line>
            <Chips label="Kształt" value={table.shape} options={shapes.map((s) => ({ value: s, label: shapeWord[s] }))} onChange={(s) => reshape(table, s)} />
            <Size item={table} W={W} H={H} least={30} step={10} onChange={(p) => resize(table, p)} />
            {!isAuto(table) && (
              <button type="button" className="btn btn-soft btn-block" onClick={() => fit(table)}>
                <Icon name="refresh" size={18} /> Dopasuj rozmiar do krzeseł
              </button>
            )}
            <button type="button" role="switch" aria-checked={table.active} onClick={() => patchT(table.id, { active: !table.active })} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl bg-fg/[0.05] px-3.5 py-2 text-left">
              <span>
                <b>Przyjmuje gości</b>
                <span className="block text-sm text-muted">Wyłączony stolik znika z planu i z rezerwacji.</span>
              </span>
              <span className={cx("relative h-8 w-14 shrink-0 rounded-full transition-colors", table.active ? "bg-ok" : "bg-fg/20")}>
                <span className={cx("absolute left-1 top-1 size-6 rounded-full bg-paper shadow transition-transform", table.active && "translate-x-6")} />
              </span>
            </button>
            <button type="button" className="btn btn-block" onClick={() => setSheet(null)}>
              Gotowe
            </button>
          </div>
        )}
        {decor && (
          <div className="space-y-4 pb-2">
            <Chips label="Rodzaj" value={decor.kind} options={(Object.keys(decorWord) as FloorDecor["kind"][]).map((v) => ({ value: v, label: decorWord[v] }))} onChange={(kind) => patchD(decor.id, { kind })} />
            {(decor.kind === "label" || decor.kind === "bar" || decor.kind === "door") && (
              <div className="grid gap-2 sm:grid-cols-3">
                {(["pl", "en", "it"] as const).map((l) => (
                  <label key={l} className="field">
                    <span>Napis ({l.toUpperCase()})</span>
                    <input className="input" value={decor.text?.[l] ?? ""} maxLength={60} onChange={(e) => patchD(decor.id, { text: { ...decor.text, [l]: e.target.value } })} />
                  </label>
                ))}
              </div>
            )}
            <Size item={decor} W={W} H={H} least={5} step={5} onChange={(p) => patchD(decor.id, p)} />
            <button type="button" className="btn btn-block" onClick={() => setSheet(null)}>
              Gotowe
            </button>
          </div>
        )}
      </Sheet>

      {/* add decor */}
      <Sheet open={sheet === "add"} onClose={() => setSheet(null)} title="Dodaj element sali">
        <div className="grid grid-cols-2 gap-2 pb-2 sm:grid-cols-4">
          {(Object.keys(decorWord) as FloorDecor["kind"][]).map((kind) => (
            <button key={kind} type="button" className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border border-line p-2 font-semibold active:scale-95" onClick={() => addDecor(kind)}>
              <svg width="64" height="36" viewBox="-40 -22 80 44" aria-hidden="true">
                {kind === "label" ? (
                  <text textAnchor="middle" dominantBaseline="central" fontSize={18} fontWeight={700} fill="var(--fg)" fillOpacity={0.7}>
                    ABC
                  </text>
                ) : (
                  <DecorGlyph kind={kind} w={kind === "plant" ? 34 : 64} h={kind === "wall" || kind === "window" || kind === "door" ? 8 : 34} />
                )}
              </svg>
              {decorWord[kind]}
            </button>
          ))}
        </div>
      </Sheet>

      {/* zones */}
      <Sheet open={sheet === "zones"} onClose={() => setSheet(null)} title="Strefy sali" size="lg">
        <div className="space-y-4 pb-2">
          {Z.map((z) => {
            const used = T.filter((t) => t.zoneId === z.id).length;
            const put = (p: Partial<FloorZone>) => setZ((list) => list.map((x) => (x.id === z.id ? { ...x, ...p } : x)));
            return (
              <div key={z.id} className="rounded-3xl border border-line p-3">
                <div className="grid gap-2 sm:grid-cols-3">
                  {(["pl", "en", "it"] as const).map((l) => (
                    <label key={l} className="field">
                      <span>Nazwa ({l.toUpperCase()})</span>
                      <input className="input" value={z.name[l] ?? ""} maxLength={60} onChange={(e) => put({ name: { ...z.name, [l]: e.target.value } })} />
                    </label>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {accents.map((a) => (
                    <button key={a} type="button" aria-label={accentWord[a]} aria-pressed={z.accent === a} title={accentWord[a]} onClick={() => put({ accent: a })} className={cx("grid size-11 place-items-center rounded-full border-2", z.accent === a ? "border-fg" : "border-transparent")}>
                      <span className="size-7 rounded-full" style={{ background: `var(--c-${a})` }} />
                    </button>
                  ))}
                  <span className="ml-auto text-sm text-muted">{used ? `${used} stol.` : "pusta"}</span>
                  {!used && Z.length > 1 && (
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setZ((list) => list.filter((x) => x.id !== z.id))}>
                      <Icon name="trash" size={16} /> Usuń
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          <button
            type="button"
            className="btn btn-soft btn-block"
            onClick={() => {
              let n = Z.length + 1;
              while (Z.some((z) => z.id === `strefa-${n}`)) n++;
              setZ((list) => [...list, { id: `strefa-${n}`, name: { pl: `Strefa ${n}` }, accent: accents[(n - 1) % accents.length] }]);
            }}
          >
            <Icon name="plus" size={18} /> Dodaj strefę
          </button>
          <button type="button" className="btn btn-block" onClick={() => setSheet(null)}>
            Gotowe
          </button>
        </div>
      </Sheet>
    </div>
  );
}

/** One big action under the plan: an icon over a word. */
function Tile({ icon, label, onClick, danger }: { icon: IconName; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cx("flex min-h-[4.25rem] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl px-0.5 text-[0.78rem] font-semibold leading-none transition-transform duration-150 active:scale-95 min-[360px]:text-[0.82rem]", danger ? "bg-bad/10 text-bad" : "bg-fg/[0.06]")}>
      <Icon name={icon} size={22} />
      <span className="max-w-full truncate">{label}</span>
    </button>
  );
}

/** The table's number: typed into a draft, saved only when it is not empty and not already in use. */
function LabelSheet({ open, table, taken, onClose, onSave }: { open: boolean; table?: ETable; taken: string[]; onClose: () => void; onSave: (label: string) => void }) {
  const [draft, setDraft] = useState("");
  const id = table?.id;
  const current = table?.label ?? "";
  useEffect(() => {
    if (open) setDraft(current);
    // a fresh draft each time the sheet opens for a table
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, id]);
  const clean = draft.trim();
  const clash = !!clean && taken.includes(clean.toLowerCase());
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!clean || clash) return;
    onSave(clean);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Numer stolika" size="sm">
      <form onSubmit={submit} className="space-y-3 pb-2">
        <input className="input tnum !min-h-16 text-center !text-3xl font-bold" value={draft} maxLength={6} inputMode="numeric" enterKeyHint="done" autoFocus aria-label="Numer stolika" aria-invalid={clash || !clean} onChange={(e) => setDraft(e.target.value.trimStart())} onFocus={(e) => e.currentTarget.select()} />
        <p className={cx("min-h-5 text-sm", clash ? "font-semibold text-bad" : "text-muted")}>{clash ? `Numer ${clean} ma już inny stolik.` : "Tak nazywa go obsługa i tak zobaczą go goście na planie."}</p>
        <button type="submit" className="btn btn-lg btn-block" disabled={!clean || clash}>
          Gotowe
        </button>
      </form>
    </Sheet>
  );
}

function Line({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span>
        <span className="font-semibold">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      {children}
    </div>
  );
}

function Chips<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: { value: V; label: string; dot?: string }[]; onChange: (v: V) => void }) {
  return (
    <div>
      <p className="label mb-1.5">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} className={cx("chip min-h-11 px-3.5", o.value === value && "chip-accent")}>
            {o.dot && <span className="size-3 rounded-full" style={{ background: `var(--c-${o.dot})` }} />}
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Width and height in plan units with − / + (for when the corner handle is too fiddly). */
function Size({ item, W, H, least, step, onChange }: { item: Box; W: number; H: number; least: number; step: number; onChange: (p: { w?: number; h?: number }) => void }) {
  const row = (label: string, key: "w" | "h", max: number) => (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-fg/[0.05] px-3 py-1.5">
      <span className="font-semibold">{label}</span>
      <span className="flex items-center gap-1">
        <button type="button" className="grid size-11 place-items-center rounded-full bg-fg/8" aria-label={`${label}: mniej`} onClick={() => onChange({ [key]: clamp(item[key] - step, least, max) })}>
          <Icon name="minus" size={16} />
        </button>
        <span className="tnum w-12 text-center font-semibold">{Math.round(item[key])}</span>
        <button type="button" className="grid size-11 place-items-center rounded-full bg-fg/8" aria-label={`${label}: więcej`} onClick={() => onChange({ [key]: clamp(item[key] + step, least, max) })}>
          <Icon name="plus" size={16} />
        </button>
      </span>
    </div>
  );
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {row("Szerokość", "w", W - item.x)}
      {row("Długość", "h", H - item.y)}
    </div>
  );
}
