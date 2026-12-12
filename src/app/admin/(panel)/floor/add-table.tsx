"use client";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { shapeFor, sizeFor } from "@/components/floor/logic";
import { TableGlyph } from "@/components/floor/plan";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { planWords, plural } from "@/lib/dict/reserve";
import type { FloorZone, TableShape } from "@/lib/types";
import { cx } from "@/lib/util";

export const shapeWord: Record<TableShape, string> = { round: "Okrągły", square: "Kwadratowy", rect: "Prostokątny", booth: "Loża" };
export const shapes = Object.keys(shapeWord) as TableShape[];
/** "1 miejsce", "3 miejsca", "6 miejsc" */
export const seatsText = (n: number) => `${n} ${plural(n, planWords.pl.seats, "pl")}`;
const chairs = (n: number) => plural(n, ["krzesło", "krzesła", "krzeseł"], "pl");

export const MAX_SEATS = 20;
const quick = [2, 4, 6, 8, 10];

/**
 * A table drawn from its number of chairs, always to scale: small tables stay small, long ones
 * shrink to fit the box. The drawing springs a little every time the number or the shape changes.
 */
export function TableSketch({ seats, shape, label, className }: { seats: number; shape: TableShape; label?: string; className?: string }) {
  const still = useReducedMotion();
  const { w, h } = sizeFor(seats, shape);
  const vh = Math.max(h + 100, 210);
  const vw = Math.max(w + 100, vh * 1.9);
  const num = Math.min(40, Math.min(w, h) * 0.5);
  return (
    <svg viewBox={`${-vw / 2} ${-vh / 2} ${vw} ${vh}`} className={className} preserveAspectRatio="xMidYMid meet" role="img" aria-label={`Szkic: stolik ${shapeWord[shape].toLowerCase()}, ${seatsText(seats)}`} style={{ fontFamily: "var(--font-sans)" }}>
      <motion.g key={`${shape}-${seats}`} initial={still ? false : { scale: 0.9, opacity: 0.5 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 520, damping: 22 }}>
        <TableGlyph shape={shape} w={w} h={h} seats={seats} look="free" />
        {label && (
          <text textAnchor="middle" dominantBaseline="central" fontSize={num} fontWeight={700} fill="var(--fg)" className="tnum">
            {label}
          </text>
        )}
      </motion.g>
    </svg>
  );
}

/**
 * "Dodaj stolik": one question — how many chairs — and a sketch that follows the answer at once.
 * The shape is chosen from the number (the owner may pick another), the zone is the one he worked
 * in last. The size on the plan comes from the same rule as the sketch (floor/logic.ts → sizeFor).
 */
export function AddTableSheet({ open, onClose, zones, zoneId, label, onAdd }: { open: boolean; onClose: () => void; zones: FloorZone[]; zoneId: string; label: string; onAdd: (t: { seats: number; shape: TableShape; zoneId: string }) => void }) {
  const [seats, setSeats] = useState(4);
  /** null = follow the number of chairs */
  const [own, setOwn] = useState<TableShape | null>(null);
  const [zone, setZone] = useState(zoneId);
  useEffect(() => {
    if (!open) return;
    setOwn(null);
    setZone(zoneId);
  }, [open, zoneId]);
  const shape = own ?? shapeFor(seats);
  const put = (n: number) => setSeats(Math.min(MAX_SEATS, Math.max(1, n)));

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Dodaj stolik"
      footer={
        <button type="button" className="btn btn-lg btn-block" onClick={() => onAdd({ seats, shape, zoneId: zones.some((z) => z.id === zone) ? zone : zones[0].id })}>
          <Icon name="plus" size={20} /> Dodaj stolik {label}
        </button>
      }
    >
      <div className="space-y-5 pb-1">
        {/* the sketch */}
        <div className="rounded-3xl bg-fg/[0.05]">
          <TableSketch seats={seats} shape={shape} label={label} className="block h-44 w-full" />
        </div>

        {/* the one question */}
        <div>
          <p className="label mb-2">Ile krzeseł?</p>
          <div className="flex items-center justify-between gap-3">
            <button type="button" aria-label="Jedno krzesło mniej" disabled={seats <= 1} onClick={() => put(seats - 1)} className="grid size-16 shrink-0 place-items-center rounded-full bg-fg/8 transition-transform duration-150 active:scale-90 disabled:opacity-35">
              <Icon name="minus" size={26} />
            </button>
            <p className="min-w-0 text-center leading-none" aria-live="polite">
              <span className="display tnum block text-[3.6rem] leading-none">{seats}</span>
              <span className="mt-1 block text-sm font-semibold text-muted">{chairs(seats)}</span>
            </p>
            <button type="button" aria-label="Jedno krzesło więcej" disabled={seats >= MAX_SEATS} onClick={() => put(seats + 1)} className="grid size-16 shrink-0 place-items-center rounded-full bg-accent text-on-accent transition-transform duration-150 active:scale-90 disabled:opacity-35">
              <Icon name="plus" size={26} />
            </button>
          </div>
          <div className="mt-3 grid grid-cols-5 gap-1.5">
            {quick.map((n) => (
              <button key={n} type="button" aria-pressed={seats === n} aria-label={seatsText(n)} onClick={() => put(n)} className={cx("tnum h-12 rounded-2xl text-lg font-bold transition-transform duration-150 active:scale-95", seats === n ? "bg-accent text-on-accent" : "bg-fg/8")}>
                {n}
              </button>
            ))}
          </div>
        </div>

        {/* shape: chosen for the number, may be changed */}
        <div>
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <p className="label">Kształt</p>
            {own ? (
              <button type="button" className="text-sm font-semibold text-accent underline underline-offset-4" onClick={() => setOwn(null)}>
                Dobierz sam
              </button>
            ) : (
              <p className="text-sm text-muted">dobrany do liczby krzeseł</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5 min-[420px]:grid-cols-4">
            {shapes.map((s) => {
              const on = s === shape;
              const mini = sizeFor(Math.min(seats, 6), s);
              return (
                <button key={s} type="button" aria-pressed={on} onClick={() => setOwn(s)} className={cx("flex min-h-12 min-w-0 items-center gap-1.5 rounded-2xl px-2 text-left text-[0.9rem] font-semibold transition-transform duration-150 active:scale-95 min-[360px]:gap-2 min-[360px]:px-2.5 min-[360px]:text-[0.95rem]", on ? "bg-accent text-on-accent" : "bg-fg/8")}>
                  <svg width="28" height="22" viewBox={`${-(mini.w + 50) / 2} ${-(mini.h + 50) / 2} ${mini.w + 50} ${mini.h + 50}`} aria-hidden="true" className="shrink-0">
                    {s === "round" ? <ellipse rx={mini.w / 2} ry={mini.h / 2} fill="none" stroke="currentColor" strokeWidth={10} /> : <rect x={-mini.w / 2} y={-mini.h / 2} width={mini.w} height={mini.h} rx={s === "booth" ? 30 : 14} fill="none" stroke="currentColor" strokeWidth={10} />}
                  </svg>
                  <span className="min-w-0 truncate">{shapeWord[s]}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* zone */}
        {zones.length > 1 && (
          <div>
            <p className="label mb-2">Strefa</p>
            <div className="flex flex-wrap gap-1.5">
              {zones.map((z) => (
                <button key={z.id} type="button" aria-pressed={z.id === zone} onClick={() => setZone(z.id)} className={cx("chip min-h-11 px-3.5 !text-[0.95rem]", z.id === zone && "chip-accent")}>
                  <span className="size-3 rounded-full" style={{ background: `var(--c-${z.accent})` }} />
                  {z.name.pl ?? z.id}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
