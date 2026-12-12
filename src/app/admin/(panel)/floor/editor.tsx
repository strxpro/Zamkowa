"use client";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { byLabel, minSeatsOf } from "@/components/floor/logic";
import { DecorGlyph, TableGlyph } from "@/components/floor/plan";
import { Dots, Stepper } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { accents, type Accent, type FloorDecor, type FloorZone, type Settings, type TableShape } from "@/lib/types";
import { clamp, cx } from "@/lib/util";
import { savePlan } from "./actions";

/**
 * The floor-plan editor. Works with a finger: tap selects, dragging moves (snapping to a 10-unit
 * grid), the round handle in the corner resizes; everything else (number, seats, shape, zone,
 * texts) sits in a bottom sheet. Nothing is written until "Zapisz układ".
 */
export type ETable = { id: string; label: string; seats: number; minSeats?: number; zoneId: string; shape: TableShape; x: number; y: number; w: number; h: number; rotation?: number; active: boolean };
type Kind = "table" | "decor";
type Sel = { kind: Kind; id: string } | null;
type Box = { x: number; y: number; w: number; h: number };

const shapeWord: Record<TableShape, string> = { round: "Okrągły", square: "Kwadratowy", rect: "Prostokątny", booth: "Loża" };
const decorWord: Record<FloorDecor["kind"], string> = { wall: "Ściana", bar: "Bar", door: "Wejście", window: "Okno", plant: "Roślina", fireplace: "Kominek", stairs: "Schody", label: "Napis" };
const decorSize: Record<FloorDecor["kind"], [number, number]> = { wall: [200, 10], bar: [160, 50], door: [70, 10], window: [120, 8], plant: [36, 36], fireplace: [60, 40], stairs: [80, 60], label: [120, 30] };
const accentWord: Record<Accent, string> = { wine: "czerwony", saffron: "bursztynowy", forest: "zielony", tomato: "ceglasty", plum: "granatowy", ink: "grafitowy" };
const zooms = [1, 1.5, 2, 3];
const snap = (v: number, grid: number) => Math.round(v / grid) * grid;

export function Editor({ floor, tables }: { floor: Settings["floor"]; tables: ETable[] }) {
  const router = useRouter();
  const toast = useToast();
  const [T, setT] = useState<ETable[]>(tables);
  const [Z, setZ] = useState<FloorZone[]>(floor.zones);
  const [D, setD] = useState<FloorDecor[]>(floor.decor);
  const [sel, setSel] = useState<Sel>(null);
  const [sheet, setSheet] = useState<"item" | "zones" | "add" | null>(null);
  const [zoom, setZoom] = useState(1);
  const [base, setBase] = useState(360);
  const [armed, setArmed] = useState(false);
  const [busy, start] = useTransition();
  const W = floor.width;
  const H = floor.height;
  const saved = useMemo(() => JSON.stringify({ t: tables, z: floor.zones, d: floor.decor }), [tables, floor]);
  const dirty = JSON.stringify({ t: T, z: Z, d: D }) !== saved;
  const scroller = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ mode: "move" | "size"; kind: Kind; id: string; sx: number; sy: number; orig: Box } | null>(null);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setBase(el.clientWidth || 360);
    measure();
    if (el.clientWidth < 640) setZoom(2);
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
  useEffect(() => setArmed(false), [sel]);
  // after a save the server's version (rounded, clamped) becomes the starting point again
  useEffect(() => {
    setT(tables);
    setZ(floor.zones);
    setD(floor.decor);
    // only when the saved content itself changed (not on every background refresh of the panel)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);

  const k = (base * zoom) / W; // CSS px per plan unit
  const table = sel?.kind === "table" ? T.find((t) => t.id === sel.id) : undefined;
  const decor = sel?.kind === "decor" ? D.find((d) => d.id === sel.id) : undefined;
  const item: (Box & { id: string }) | undefined = table ?? decor;

  const patchT = (id: string, p: Partial<ETable>) => setT((list) => list.map((t) => (t.id === id ? { ...t, ...p } : t)));
  const patchD = (id: string, p: Partial<FloorDecor>) => setD((list) => list.map((d) => (d.id === id ? { ...d, ...p } : d)));
  const patch = (kind: Kind, id: string, p: Partial<Box>) => (kind === "table" ? patchT(id, p) : patchD(id, p));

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
    if (t && (t.shape === "round" || t.shape === "square")) w = h = Math.min(Math.max(w, h), W - g.orig.x, H - g.orig.y);
    patch(g.kind, g.id, { w, h });
  };
  const up = () => {
    drag.current = null;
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

  /* ── adding, copying, removing ── */
  const freeSpot = (w: number, h: number): { x: number; y: number } => {
    for (let y = 40; y + h <= H - 20; y += 20) for (let x = 40; x + w <= W - 20; x += 20) if (!T.some((t) => x < t.x + t.w + 20 && x + w + 20 > t.x && y < t.y + t.h + 20 && y + h + 20 > t.y)) return { x, y };
    return { x: snap(W / 2 - w / 2, 10), y: snap(H / 2 - h / 2, 10) };
  };
  const nextLabel = () => String(Math.max(0, ...T.map((t) => Number.parseInt(t.label, 10)).filter((n) => Number.isFinite(n))) + 1);
  const newId = (label: string) => {
    const baseId = `t${label.toLowerCase().replace(/[^a-z0-9]/g, "") || "x"}`;
    let id = baseId;
    for (let i = 2; T.some((t) => t.id === id); i++) id = `${baseId}-${i}`;
    return id;
  };
  const addTable = (from?: ETable) => {
    const label = nextLabel();
    const w = from?.w ?? 60;
    const h = from?.h ?? 60;
    const t: ETable = { id: newId(label), label, seats: from?.seats ?? 2, minSeats: from?.minSeats, zoneId: from?.zoneId ?? Z[0].id, shape: from?.shape ?? "square", ...freeSpot(w, h), w, h, rotation: from?.rotation, active: true };
    setT((list) => [...list, t]);
    setSel({ kind: "table", id: t.id });
    setSheet(from ? null : "item");
  };
  const addDecor = (kind: FloorDecor["kind"]) => {
    const [w, h] = decorSize[kind];
    const d: FloorDecor = { id: `d-${Date.now().toString(36)}`, kind, x: snap(W / 2 - w / 2, 5), y: snap(H / 2 - h / 2, 5), w, h, ...(kind === "label" ? { text: { pl: "Napis" } } : {}) };
    setD((list) => [...list, d]);
    setSel({ kind: "decor", id: d.id });
    setSheet(kind === "label" ? "item" : null);
  };
  const removeSel = () => {
    if (!sel) return;
    if (sel.kind === "table") setT((list) => list.filter((t) => t.id !== sel.id));
    else setD((list) => list.filter((d) => d.id !== sel.id));
    setSel(null);
    setSheet(null);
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
      router.refresh();
    });
  const reset = () => {
    setT(tables);
    setZ(floor.zones);
    setD(floor.decor);
    setSel(null);
  };

  const handle = 15 / k;
  const zoneName = (id: string) => Z.find((z) => z.id === id)?.name.pl ?? "—";

  return (
    <div className="space-y-3">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-sm" onClick={() => addTable()}>
          <Icon name="plus" size={18} /> Stolik
        </button>
        <button type="button" className="btn btn-sm btn-soft" onClick={() => setSheet("add")}>
          <Icon name="plus" size={18} /> Element sali
        </button>
        <button type="button" className="btn btn-sm btn-soft" onClick={() => setSheet("zones")}>
          <Icon name="grid" size={18} /> Strefy
        </button>
        <div className="ml-auto flex items-center gap-1 rounded-full bg-fg/8 p-1">
          <button type="button" className="grid size-10 place-items-center rounded-full disabled:opacity-40" aria-label="Pomniejsz" disabled={zoom === zooms[0]} onClick={() => setZoom(zooms[Math.max(0, zooms.indexOf(zoom) - 1)])}>
            <Icon name="minus" size={18} />
          </button>
          <span className="tnum w-12 text-center text-sm font-semibold">{Math.round(zoom * 100)}%</span>
          <button type="button" className="grid size-10 place-items-center rounded-full disabled:opacity-40" aria-label="Powiększ" disabled={zoom === zooms[zooms.length - 1]} onClick={() => setZoom(zooms[Math.min(zooms.length - 1, zooms.indexOf(zoom) + 1)])}>
            <Icon name="plus" size={18} />
          </button>
        </div>
      </div>

      {/* canvas */}
      <div ref={scroller} className="overflow-auto overscroll-contain rounded-[1.75rem] border border-line bg-card" style={{ maxHeight: zoom > 1 ? "68vh" : undefined }}>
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
            return (
              <g key={t.id} style={{ touchAction: "none", cursor: "grab", opacity: t.active ? 1 : 0.45 }} onPointerDown={(e) => down(e, "table", t.id, "move")} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
                <rect x={t.x - 8} y={t.y - 8} width={t.w + 16} height={t.h + 16} fill="transparent" />
                <g transform={`translate(${t.x + t.w / 2} ${t.y + t.h / 2}) rotate(${t.rotation ?? 0})`}>
                  <TableGlyph shape={t.shape} w={t.w} h={t.h} seats={t.seats} look={on ? "selected" : "free"} />
                </g>
                <text x={t.x + t.w / 2} y={t.y + t.h / 2} textAnchor="middle" dominantBaseline="central" fontSize={num} fontWeight={700} fill={on ? "var(--on-accent)" : "var(--fg)"} className="tnum" pointerEvents="none">
                  {t.label}
                </text>
              </g>
            );
          })}
          {item && sel && (
            <circle
              cx={item.x + item.w + 4}
              cy={item.y + item.h + 4}
              r={handle}
              fill="var(--fg)"
              stroke="var(--bg)"
              strokeWidth={3 / k}
              style={{ touchAction: "none", cursor: "nwse-resize" }}
              onPointerDown={(e) => down(e, sel.kind, sel.id, "size")}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              aria-label="Zmień rozmiar"
            />
          )}
        </svg>
      </div>

      {/* what is selected */}
      <div className="min-h-[4.5rem] rounded-3xl bg-card p-3 shadow-[0_1px_0_var(--line)]">
        {!item || !sel ? (
          <p className="flex items-center gap-2.5 py-2 text-muted">
            <Icon name="info" size={20} className="shrink-0" /> Dotknij stolika, żeby go zaznaczyć. Przeciągnij, żeby przesunąć; kółko w rogu zmienia rozmiar.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <p className="mr-auto min-w-0 font-semibold">
              {table ? (
                <>
                  Stolik {table.label} <span className="font-normal text-muted">· {table.seats} os. · {zoneName(table.zoneId)}</span>
                </>
              ) : (
                decorWord[decor!.kind]
              )}
            </p>
            <button type="button" className="btn btn-sm" onClick={() => setSheet("item")}>
              <Icon name="edit" size={16} /> Edytuj
            </button>
            <button type="button" className="btn btn-sm btn-soft" onClick={rotate}>
              <Icon name="refresh" size={16} /> Obróć
            </button>
            {table && (
              <button type="button" className="btn btn-sm btn-soft" onClick={() => addTable(table)}>
                <Icon name="copy" size={16} /> Kopia
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                if (!armed) return setArmed(true);
                removeSel();
              }}
            >
              <Icon name="trash" size={16} /> {armed ? "Na pewno?" : "Usuń"}
            </button>
          </div>
        )}
      </div>

      {/* save */}
      {dirty && (
        <div className="glass sticky bottom-[calc(5.1rem+env(safe-area-inset-bottom))] z-20 flex items-center gap-2 rounded-[1.6rem] p-1.5 lg:bottom-4">
          <button type="button" className="btn btn-lg flex-1" onClick={save} disabled={busy}>
            {busy ? <Dots /> : "Zapisz układ"}
          </button>
          <button type="button" className="btn btn-lg btn-ghost" onClick={reset} disabled={busy}>
            Cofnij
          </button>
        </div>
      )}

      {/* fields of the selected thing */}
      <Sheet open={sheet === "item" && !!item} onClose={() => setSheet(null)} title={table ? `Stolik ${table.label}` : decor ? decorWord[decor.kind] : undefined}>
        {table && (
          <div className="space-y-4 pb-2">
            <label className="field">
              <span>Numer stolika</span>
              <input className="input" value={table.label} maxLength={6} inputMode="numeric" onChange={(e) => patchT(table.id, { label: e.target.value.trimStart() })} />
            </label>
            <Line label="Miejsca">
              <Stepper value={table.seats} min={1} max={40} onChange={(n) => patchT(table.id, { seats: n, minSeats: table.minSeats && table.minSeats > n ? n : table.minSeats })} />
            </Line>
            <Line label="Od ilu osób" hint={table.minSeats ? "ustawione ręcznie" : "automatycznie: miejsca − 2"}>
              <Stepper value={minSeatsOf(table)} min={1} max={table.seats} onChange={(n) => patchT(table.id, { minSeats: n === Math.max(1, table.seats - 2) ? undefined : n })} />
            </Line>
            <Chips label="Kształt" value={table.shape} options={(Object.keys(shapeWord) as TableShape[]).map((s) => ({ value: s, label: shapeWord[s] }))} onChange={(s) => patchT(table.id, { shape: s, ...(s === "round" || s === "square" ? { h: table.w } : {}) })} />
            <Chips label="Strefa" value={table.zoneId} options={Z.map((z) => ({ value: z.id, label: z.name.pl ?? z.id, dot: z.accent }))} onChange={(z) => patchT(table.id, { zoneId: z })} />
            <Size item={table} W={W} H={H} least={30} step={10} onChange={(p) => patchT(table.id, table.shape === "round" || table.shape === "square" ? { w: p.w ?? p.h, h: p.w ?? p.h } : p)} />
            <button type="button" role="switch" aria-checked={table.active} onClick={() => patchT(table.id, { active: !table.active })} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl bg-fg/[0.05] px-3.5 text-left">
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
        <button type="button" className="grid size-10 place-items-center rounded-full bg-fg/8" aria-label={`${label}: mniej`} onClick={() => onChange({ [key]: clamp(item[key] - step, least, max) })}>
          <Icon name="minus" size={16} />
        </button>
        <span className="tnum w-12 text-center font-semibold">{Math.round(item[key])}</span>
        <button type="button" className="grid size-10 place-items-center rounded-full bg-fg/8" aria-label={`${label}: więcej`} onClick={() => onChange({ [key]: clamp(item[key] + step, least, max) })}>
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
