/** Floor-plan rules shared by the server (lib/availability.ts) and the browser (plan, booking, staff screen). Pure. */
import type { Table } from "@/lib/types";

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
