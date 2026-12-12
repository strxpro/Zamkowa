/** Floor-plan rules shared by the server (lib/availability.ts) and the browser (plan, booking, staff screen). Pure. */
import type { Table, TableShape } from "@/lib/types";

/** soon = free now, but a reservation starts within the window that was asked about (90 min on the live floor) */
export type TableState = "free" | "taken" | "soon" | "blocked";

export type PlanTable = Pick<Table, "id" | "label" | "seats" | "zoneId" | "shape" | "x" | "y" | "w" | "h" | "rotation">;

/** how far ahead the live floor looks for the next reservation of a free table */
export const SOON_MIN = 90;
/** a booked table is held this long after the booked time */
export const HOLD_MIN = 15;

export const minSeatsOf = (t: Pick<Table, "seats" | "minSeats">) => t.minSeats ?? Math.max(1, t.seats - 2);

/** A table suits a party when it is neither too small nor wastefully big. */
export const fits = (t: Pick<Table, "seats" | "minSeats">, guests: number) => guests >= minSeatsOf(t) && guests <= t.seats;

/** Why a table does not suit a party: "small" (not enough seats) or "big" (kept for larger groups). */
export const misfit = (t: Pick<Table, "seats" | "minSeats">, guests: number): "small" | "big" | null => (guests > t.seats ? "small" : guests < minSeatsOf(t) ? "big" : null);

type Box = Pick<Table, "x" | "y" | "w" | "h">;

/** Gap between two tables' outlines in plan units (0 when they touch or overlap). */
export function gap(a: Box, b: Box): number {
  const dx = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w));
  const dy = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
  return Math.hypot(dx, dy);
}

/** Natural order of table labels: "2" < "10" < "T3". */
export const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, "pl", { numeric: true });

/** "5", "5 i 6", "5, 6 i 7" */
export function joinLabels(labels: string[], and = "i"): string {
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} ${and} ${labels[labels.length - 1]}`;
}

/* ───────────── a table drawn from its number of chairs (the editor's "ile krzeseł?") ───────────── */

const r10 = (v: number) => Math.round(v / 10) * 10;
/** chairs along one long side of a straight table; from eight seats up one more sits at each end */
const perSide = (seats: number, ends: boolean) => Math.ceil((seats - (ends ? 2 : 0)) / 2);

/** The shape we suggest for a party: a small square for two, a square four-top, then a rectangle that grows in length. */
export const shapeFor = (seats: number): TableShape => (seats <= 4 ? "square" : "rect");

/**
 * Size of a table top in plan units for that many chairs (the plan is about 1000 units wide, a
 * chair takes about 50 along an edge). One rule for the editor's sketch and for the stored table,
 * so what the owner sees when he says "8 krzeseł" is what lands on the plan.
 */
export function sizeFor(seats: number, shape: TableShape): { w: number; h: number } {
  const n = Math.min(40, Math.max(1, Math.round(seats)));
  if (shape === "round") {
    const d = Math.min(600, 56 + 10 * n);
    return { w: d, h: d };
  }
  if (shape === "square") {
    const side = n <= 2 ? 70 : n <= 4 ? 90 : Math.min(600, Math.max(90, r10(perSide(n, n >= 8) * 46)));
    return { w: side, h: side };
  }
  if (shape === "booth") return { w: Math.min(600, Math.max(100, r10(perSide(n, false) * 65))), h: 70 };
  if (n <= 2) return { w: 100, h: 70 };
  return { w: Math.min(600, Math.max(110, perSide(n, n >= 8) * 50 + (n >= 8 ? 40 : 0))), h: n <= 4 ? 80 : n <= 8 ? 90 : 100 };
}

/** True while a table still has (roughly) the size its chairs give it, lying either way: nobody stretched it by hand. */
export function autoSized(t: Pick<Table, "seats" | "shape" | "w" | "h">, slack = 20): boolean {
  const s = sizeFor(t.seats, t.shape);
  const near = (a: number, b: number) => Math.abs(a - b) <= slack;
  return (near(t.w, s.w) && near(t.h, s.h)) || (near(t.w, s.h) && near(t.h, s.w));
}

/**
 * The same table with a new top size: it keeps its centre and the way it lies (a table standing
 * upright stays upright), snaps to the 10-unit grid and stays inside the room.
 */
export function resized(t: Box, size: { w: number; h: number }, W: number, H: number): Box {
  const upright = t.h > t.w && size.w !== size.h;
  const w = Math.min(upright ? Math.min(size.w, size.h) : Math.max(size.w, size.h), W);
  const h = Math.min(upright ? Math.max(size.w, size.h) : Math.min(size.w, size.h), H);
  const fit = (v: number, len: number, max: number) => Math.min(Math.max(0, r10(v)), Math.max(0, max - len));
  return { w, h, x: fit(t.x + t.w / 2 - w / 2, w, W), y: fit(t.y + t.h / 2 - h / 2, h, H) };
}

/**
 * Top-left corner of the free spot closest to `near` where a w × h table stands clear of
 * everything in `taken` (other tables and their chairs, the bar, walls); null when the room is full.
 */
export function freeSpot(taken: Box[], w: number, h: number, W: number, H: number, near: { x: number; y: number }, margin = 40): { x: number; y: number } | null {
  const edge = 30;
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (let y = edge; y + h <= H - edge; y += 10)
    for (let x = edge; x + w <= W - edge; x += 10) {
      const d = (x + w / 2 - near.x) ** 2 + (y + h / 2 - near.y) ** 2;
      if (d >= bestD) continue;
      if (taken.some((b) => x < b.x + b.w + margin && x + w + margin > b.x && y < b.y + b.h + margin && y + h + margin > b.y)) continue;
      best = { x, y };
      bestD = d;
    }
  return best;
}

/** The next table number: one more than the highest number in use ("T3" counts as 3). */
export const nextLabel = (tables: { label: string }[]): string => String(Math.max(0, ...tables.map((t) => Number.parseInt(t.label.replace(/^\D+/, ""), 10)).filter((n) => Number.isFinite(n))) + 1);
