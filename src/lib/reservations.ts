import "server-only";
/**
 * Reservation lifecycle and the live state of the tables. Every status change (panel, Telegram,
 * guest's own link, staff screen, POS) goes through setReservationStatus() so the guest's e-mail
 * and the screens hear about it (lib/hooks.ts); every live change of a table (free / occupied /
 * blocked) goes through setTableLive() / freeTable() so the connected till hears about it.
 * Finding free tables lives in lib/availability.ts.
 */
import { after } from "next/server";
import { db } from "./db";
import { reservationChanged } from "./hooks";
import { posEmit } from "./pos";
import type { Reservation, ReservationStatus, Table, TableLive } from "./types";
import { addDays, instant, local } from "./util";

export const reservationStatusLabel: Record<ReservationStatus, string> = {
  pending: "Czeka na potwierdzenie",
  confirmed: "Potwierdzona",
  seated: "Przy stoliku",
  completed: "Zakończona",
  cancelled: "Odwołana",
  no_show: "Nie przyszli",
};

/** Reservations that still hold a table. */
export const holdsTable = (r: Pick<Reservation, "status">) => r.status === "pending" || r.status === "confirmed" || r.status === "seated";

/** The sensible next steps offered as buttons (the owner can still set any status by hand). */
export const reservationFlow: Record<ReservationStatus, ReservationStatus[]> = {
  pending: ["confirmed", "seated", "cancelled"],
  confirmed: ["seated", "no_show", "cancelled"],
  seated: ["completed"],
  completed: [],
  cancelled: [],
  no_show: ["seated"],
};

/** A guest may cancel on their own while the visit has not started and nobody is at the table yet. */
export const guestCanCancel = (r: Pick<Reservation, "status" | "date" | "time">, now = Date.now()) => (r.status === "pending" || r.status === "confirmed") && instant(r.date, r.time).getTime() > now;

/** Runs `job` after the response has been sent (a slow till must never make a waiter wait). */
function later(job: () => Promise<unknown>) {
  try {
    after(job);
  } catch {
    // outside a request (a script, the bot's long-poll loop): just do not wait for it
    void job().catch(() => {});
  }
}

/* ───────────────────────────── live table state ───────────────────────────── */

export type LiveOpts = {
  /** when the state is expected to end: an ISO instant or a restaurant-local "HH:mm" (the next such hour) */
  until?: string | null;
  note?: string | null;
  /** who did it: "screen", "panel", "pos", "telegram", "reservation" — "pos" is not echoed back to the till */
  by?: string;
};

/** "19:30" → the next 19:30 in restaurant time; ISO strings pass through; rubbish → undefined */
export function untilInstant(value: string | null | undefined, now = new Date()): string | undefined {
  if (!value) return undefined;
  if (/^\d{1,2}:\d{2}$/.test(value)) {
    const time = value.padStart(5, "0");
    const today = local(now).date;
    const at = instant(today, time);
    return (at.getTime() > now.getTime() ? at : instant(addDays(today, 1), time)).toISOString();
  }
  const t = Date.parse(value);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

/**
 * Set what is happening at a table right now. "occupied" without an end time lasts one standard
 * visit; "blocked" without an end time stays until somebody unblocks it.
 */
export async function setTableLive(tableId: string, live: TableLive, opts: LiveOpts = {}): Promise<Table | { error: string }> {
  const now = new Date();
  let until = live === "free" ? undefined : untilInstant(opts.until, now);
  if (live === "occupied" && !until) until = new Date(now.getTime() + (await db.settings()).reservations.durationMin * 60000).toISOString();
  const note = live === "free" ? undefined : opts.note?.trim().slice(0, 80) || undefined;
  const table = await db.update("tables", tableId, (t) => {
    t.live = live;
    if (until) t.liveUntil = until;
    else delete t.liveUntil;
    if (note) t.liveNote = note;
    else delete t.liveNote;
  });
  if (!table) return { error: "Nie ma takiego stolika." };
  if (opts.by !== "pos") later(() => posEmit("table.status", { id: table.id, label: table.label, status: table.live, until: table.liveUntil ?? null, note: table.liveNote ?? null }));
  return table;
}

/**
 * The guests left: the table is free again. A reservation that was sitting there is closed
 * ("Zakończona"), which also frees the other tables of that party.
 */
export async function freeTable(tableId: string, by?: string): Promise<Table | { error: string }> {
  const seated = (await db.list("reservations")).filter((r) => r.status === "seated" && r.tableIds.includes(tableId));
  for (const r of seated) await setReservationStatus(r.id, "completed", by);
  return setTableLive(tableId, "free", { by });
}

/* ───────────────────────────── reservation status ───────────────────────────── */

export async function setReservationStatus(id: string, status: ReservationStatus, by?: string): Promise<Reservation | { error: string }> {
  const current = await db.get("reservations", id);
  if (!current) return { error: "Nie ma takiej rezerwacji." };
  const prev = current.status;
  if (prev === status) return current;
  const now = new Date();
  const r = await db.update("reservations", id, (doc) => {
    doc.status = status;
    doc.updatedAt = now.toISOString();
  });
  if (!r) return { error: "Nie ma takiej rezerwacji." };

  // keep the live floor in step: seated guests occupy their tables, leaving frees them
  if (status === "seated") {
    // a party that sits down late still gets its full visit
    const until = new Date(Math.max(now.getTime(), instant(r.date, r.time).getTime()) + r.durationMin * 60000).toISOString();
    for (const tableId of r.tableIds) await setTableLive(tableId, "occupied", { until, note: `${r.name} · ${r.guests} os.`, by });
  } else if (prev === "seated") {
    for (const tableId of r.tableIds) await setTableLive(tableId, "free", { by });
  }
  await reservationChanged(r, prev, by);
  return r;
}

/** Find a reservation by its id or by the code guests and staff read out loud ("ZK-4821"). */
export async function findReservation(idOrCode: string): Promise<Reservation | undefined> {
  const key = idOrCode.trim();
  if (!key) return undefined;
  return (await db.get("reservations", key)) ?? (await db.find("reservations", (r) => r.code.toLowerCase() === key.toLowerCase()));
}

/* ───────────────────────────── staff actions ───────────────────────────── */

/** What a waiter can do with one tap on the staff screen or in the panel's live floor. */
export type StaffAction = { action: "table"; tableId: string; live: TableLive; until?: string; note?: string } | { action: "reservation"; id: string; status: ReservationStatus };

export async function staffAction(a: StaffAction, by: string): Promise<{ ok: string } | { error: string }> {
  if (a.action === "table") {
    const t = a.live === "free" ? await freeTable(a.tableId, by) : await setTableLive(a.tableId, a.live, { until: a.until, note: a.note, by });
    if ("error" in t) return t;
    return { ok: `Stolik ${t.label}: ${{ free: "wolny", occupied: "zajęty", blocked: "zablokowany" }[t.live]}` };
  }
  const r = await setReservationStatus(a.id, a.status, by);
  if ("error" in r) return r;
  return { ok: `${r.name}: ${reservationStatusLabel[r.status].toLowerCase()}` };
}
