import "server-only";
/**
 * Which table is free when. One model for every screen:
 *   - a visit occupies its tables for [start, start + durationMin);
 *   - reservations that are pending / confirmed / seated hold their tables (holdsTable);
 *   - the live state staff or the till set on a table (occupied / blocked) counts from NOW until
 *     `liveUntil` (or for one standard visit when no end was given);
 *   - a table suits a party when minSeats ≤ guests ≤ seats (components/floor/logic.ts → fits).
 * The booking page, the panel, the staff screen, the POS API and the Telegram assistant all ask here.
 */
import { byLabel, fits, gap, joinLabels, minSeatsOf, SOON_MIN, type PlanTable, type TableState } from "@/components/floor/logic";
import { db } from "./db";
import { reservationCreated } from "./hooks";
import { hoursOn } from "./hours";
import type { Locale } from "./i18n";
import { holdsTable } from "./reservations";
import type { Reservation, ReservationStatus, Settings, Table, TableLive } from "./types";
import { addDays, fromMin, instant, local, secret, shortCode, toMin, uid } from "./util";

export type { TableState } from "@/components/floor/logic";

/* ───────────────────────────── time helpers ───────────────────────────── */

/** whole minutes since 1970: every interval below is compared in these */
const em = (at: Date | string | number) => Math.floor(new Date(at).getTime() / 60000);
const startOf = (date: string, time: string) => em(instant(date, time));
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** an occupied table whose expected end passed this long ago was simply never released */
const OVERSTAY_MIN = 60;
/** tables further apart than this (plan units on a 1000-wide plan) are not pushed together */
const JOIN_GAP = 110;

/** Minutes between two bookable start times: the owner's setting (panel → Rezerwacje → Zasady), a quarter of an hour by default. */
export const slotStep = (cfg: Pick<Settings["reservations"], "slotMin">) => Math.max(5, Math.floor(Number(cfg.slotMin)) || 15);

/**
 * Bookable start times of a day, in minutes from that day's midnight.
 * Last start = closing − durationMin, and never later than an hour before closing.
 */
export function bookableWindow(settings: Pick<Settings, "hours" | "specialDays" | "reservations">, date: string): { closed: boolean; open: number; last: number; close: number } {
  const day = hoursOn(settings, date);
  const open = toMin(day.open);
  let close = toMin(day.close);
  if (close <= open) close += 1440;
  const last = Math.min(close - Math.max(settings.reservations.durationMin, 60), 1439);
  return { closed: day.closed || last < open, open, last, close };
}

/* ───────────────────────────── busy intervals ───────────────────────────── */

type Busy = { from: number; to: number; kind: "reservation" | "occupied" | "blocked"; reservation?: Reservation };

/** What the live state of a table means in time: busy from now until … (null = free). */
export function liveSpan(t: Pick<Table, "live" | "liveUntil">, now: number, durationMin: number): { kind: "occupied" | "blocked"; from: number; to: number } | null {
  if (t.live === "free") return null;
  if (!t.liveUntil) return { kind: t.live, from: now, to: now + durationMin };
  const until = em(t.liveUntil);
  if (until > now) return { kind: t.live, from: now, to: until };
  // a block ends on time; guests may linger a little past the expected end
  if (t.live === "occupied" && now - until < OVERSTAY_MIN) return { kind: "occupied", from: now, to: now + 15 };
  return null;
}

/** The live state as it should be read right now (an expired block or a forgotten "occupied" is free). */
export const liveNow = (t: Pick<Table, "live" | "liveUntil">, durationMin: number, now = Date.now()): TableLive => liveSpan(t, em(now), durationMin)?.kind ?? "free";

type World = { settings: Settings; tables: Table[]; reservations: Reservation[]; now: number };

async function world(): Promise<World> {
  const [settings, tables, reservations] = await Promise.all([db.settings(), db.list("tables"), db.list("reservations")]);
  return { settings, tables: tables.filter((t) => t.active).sort(byLabel), reservations: reservations.filter(holdsTable), now: em(Date.now()) };
}

/** Every interval during which each table cannot take new guests. */
function busyMap(w: World, exceptReservationId?: string): Map<string, Busy[]> {
  const map = new Map<string, Busy[]>(w.tables.map((t) => [t.id, []]));
  for (const t of w.tables) {
    const live = liveSpan(t, w.now, w.settings.reservations.durationMin);
    if (live) map.get(t.id)!.push(live);
  }
  for (const r of w.reservations) {
    if (r.id === exceptReservationId) continue;
    const from = startOf(r.date, r.time);
    for (const id of r.tableIds) map.get(id)?.push({ from, to: from + r.durationMin, kind: "reservation", reservation: r });
  }
  return map;
}

const overlaps = (b: Busy, from: number, to: number) => b.from < to && b.to > from;
const isFree = (busy: Busy[] | undefined, from: number, to: number) => !busy?.some((b) => overlaps(b, from, to));

/** State of one table for guests arriving at `from` and staying (or being looked ahead) until `to`. */
function stateOf(busy: Busy[], from: number, to: number): TableState {
  let soon = false;
  let taken = false;
  for (const b of busy) {
    if (!overlaps(b, from, to)) continue;
    if (b.from > from) soon = true;
    else if (b.kind === "blocked") return "blocked";
    else taken = true;
  }
  return taken ? "taken" : soon ? "soon" : "free";
}

/* ───────────────────────────── joining tables ───────────────────────────── */

/**
 * The smallest group of neighbouring free tables of one zone that seats `guests` (two or three
 * tables pushed together). Used only for parties larger than any single table.
 */
function combine(tables: Table[], guests: number, scale: number): Table[] | null {
  const near = (a: Table, b: Table) => a.zoneId === b.zoneId && gap(a, b) <= JOIN_GAP * scale;
  type Pick = { set: Table[]; seats: number; spread: number };
  const found: Pick[] = [];
  const consider = (set: Table[], spread: number) => {
    const seats = set.reduce((s, t) => s + t.seats, 0);
    if (seats >= guests) found.push({ set, seats, spread });
  };
  for (let i = 0; i < tables.length; i++)
    for (let j = i + 1; j < tables.length; j++) {
      const a = tables[i];
      const b = tables[j];
      if (!near(a, b)) continue;
      consider([a, b], gap(a, b));
      for (let k = 0; k < tables.length; k++) {
        const c = tables[k];
        if (k === i || k === j) continue;
        if (near(c, a) || near(c, b)) consider([a, b, c], gap(a, b) + Math.min(gap(c, a), gap(c, b)));
      }
    }
  // fewest tables, then fewest spare seats, then the closest together
  found.sort((x, y) => x.set.length - y.set.length || x.seats - y.seats || x.spread - y.spread);
  return found[0]?.set.sort(byLabel) ?? null;
}

/** Tables the house would give this party at that time when the guest does not choose: best first. */
function candidates(w: World, busy: Map<string, Busy[]>, guests: number, from: number, to: number): { singles: Table[]; joined: Table[] | null; possible: boolean } {
  const free = w.tables.filter((t) => isFree(busy.get(t.id), from, to));
  const singles = free.filter((t) => fits(t, guests)).sort((a, b) => a.seats - b.seats || byLabel(a, b));
  const biggest = Math.max(0, ...w.tables.map((t) => t.seats));
  const scale = w.settings.floor.width / 1000;
  // joining is only for parties no single table can take
  const joined = !singles.length && guests > biggest ? combine(free, guests, scale) : null;
  const possible = w.tables.some((t) => fits(t, guests)) || (guests > biggest && !!combine(w.tables, guests, scale));
  return { singles, joined, possible };
}

/* ───────────────────────────── public API ───────────────────────────── */

/**
 * Bookable start times of a day with how many suitable tables are free at each (0 = full).
 * `tableIds` are the free tables that suit the party, best fit first; for a party larger than any
 * table it is the one set of neighbouring tables we would push together.
 */
export async function slotsFor(date: string, guests: number): Promise<{ time: string; free: number; tableIds: string[] }[]> {
  if (!isDate(date) || !Number.isFinite(guests) || guests < 1) return [];
  const w = await world();
  const today = local().date;
  if (date < today || date > addDays(today, w.settings.reservations.maxDaysAhead)) return [];
  return slotsOn(w, busyMap(w), date, guests);
}

/** slotsFor() of one day inside a world that is already loaded. */
function slotsOn(w: World, busy: Map<string, Busy[]>, date: string, guests: number): { time: string; free: number; tableIds: string[] }[] {
  const cfg = w.settings.reservations;
  const win = bookableWindow(w.settings, date);
  if (win.closed) return [];
  const step = slotStep(cfg);
  const out: { time: string; free: number; tableIds: string[] }[] = [];
  for (let m = win.open; m <= win.last; m += step) {
    const time = fromMin(m);
    const from = startOf(date, time);
    if (from < w.now + cfg.leadMin) continue;
    const c = candidates(w, busy, guests, from, from + cfg.durationMin);
    out.push(c.singles.length ? { time, free: c.singles.length, tableIds: c.singles.map((t) => t.id) } : { time, free: c.joined ? 1 : 0, tableIds: c.joined?.map((t) => t.id) ?? [] });
  }
  return out;
}

/**
 * The booking calendar: every day from today to the last bookable one with the number of start
 * times that can still be booked (`slots`) and how many of them have room for the party (`free`).
 * closed = the restaurant is shut; slots 0 on an open day = too late to book it online;
 * free 0 = fully booked for a party of that size. One load of the data for the whole range.
 */
export async function daysFor(guests: number): Promise<{ date: string; closed: boolean; slots: number; free: number }[]> {
  if (!Number.isFinite(guests) || guests < 1) return [];
  const w = await world();
  const busy = busyMap(w);
  const today = local().date;
  return Array.from({ length: Math.max(0, w.settings.reservations.maxDaysAhead) + 1 }, (_, i) => {
    const date = addDays(today, i);
    const slots = slotsOn(w, busy, date, guests);
    return { date, closed: hoursOn(w.settings, date).closed, slots: slots.length, free: slots.filter((s) => s.free > 0).length };
  });
}

/**
 * State of every active table for a visit starting at `date` `time`:
 *   free    — nothing in the way for the whole visit,
 *   soon    — free at that moment, but somebody else's reservation starts before the visit would end,
 *   taken   — guests sit there or a reservation is running at that moment,
 *   blocked — switched off by staff.
 * The live state of the room is part of the picture whenever the visit overlaps "now".
 */
export async function tableStates(date: string, time: string, durationMin?: number): Promise<Record<string, TableState>> {
  return statesFor(await world(), date, time, durationMin);
}

function statesFor(w: World, date: string, time: string, durationMin?: number, exceptReservationId?: string): Record<string, TableState> {
  if (!isDate(date) || !isTime(time)) return {};
  const busy = busyMap(w, exceptReservationId);
  const from = startOf(date, time);
  const to = from + (durationMin ?? w.settings.reservations.durationMin);
  return Object.fromEntries(w.tables.map((t) => [t.id, stateOf(busy.get(t.id) ?? [], from, to)]));
}

/** tableStates() for moving an existing reservation: its own hold does not count against it. */
export async function tableStatesExcept(reservationId: string, date: string, time: string, durationMin?: number): Promise<Record<string, TableState>> {
  return statesFor(await world(), date, time, durationMin, reservationId);
}

const planTable = (t: Table): PlanTable => ({ id: t.id, label: t.label, seats: t.seats, zoneId: t.zoneId, shape: t.shape, x: t.x, y: t.y, w: t.w, h: t.h, rotation: t.rotation });

/** The room right now, safe to show to anyone (no names): soon = free, but reserved within the next 90 minutes. */
export async function liveFloor(): Promise<{ tables: PlanTable[]; state: Record<string, TableState>; floor: Settings["floor"]; updatedAt: string }> {
  const w = await world();
  const busy = busyMap(w);
  return {
    tables: w.tables.map(planTable),
    state: Object.fromEntries(w.tables.map((t) => [t.id, stateOf(busy.get(t.id) ?? [], w.now, w.now + SOON_MIN)])),
    floor: w.settings.floor,
    updatedAt: new Date().toISOString(),
  };
}

/** What the booking page needs for step 2: states for the visit plus the tables we would pick ourselves. */
export async function visitOptions(date: string, time: string, guests: number): Promise<{ state: Record<string, TableState>; suggested: string[]; joined: boolean; freeUntil: Record<string, string> }> {
  const w = await world();
  if (!isDate(date) || !isTime(time)) return { state: {}, suggested: [], joined: false, freeUntil: {} };
  const busy = busyMap(w);
  const from = startOf(date, time);
  const to = from + w.settings.reservations.durationMin;
  const state = Object.fromEntries(w.tables.map((t) => [t.id, stateOf(busy.get(t.id) ?? [], from, to)]));
  const c = candidates(w, busy, Math.max(1, guests || 1), from, to);
  // "soon" tables: tell the guest until when they are free
  const freeUntil: Record<string, string> = {};
  for (const t of w.tables) {
    if (state[t.id] !== "soon") continue;
    const next = Math.min(...(busy.get(t.id) ?? []).filter((b) => b.from > from).map((b) => b.from));
    if (Number.isFinite(next)) freeUntil[t.id] = local(next * 60000).time;
  }
  return { state, suggested: c.singles.length ? [c.singles[0].id] : (c.joined?.map((t) => t.id) ?? []), joined: !c.singles.length && !!c.joined, freeUntil };
}

/* ───────────────────────────── creating a reservation ───────────────────────────── */

export type CreateInput = {
  date: string;
  time: string;
  guests: number;
  tableIds?: string[];
  name: string;
  phone: string;
  email?: string;
  note?: string;
  occasion?: string;
  locale: Locale;
  source: Reservation["source"];
  status?: ReservationStatus;
};
export type CreateError = { error: string; code: string };
export type CreateOpts = {
  /** staff override ("mimo zajętości"): skips opening hours, lead time, capacity and clash checks */
  force?: boolean;
};

const fail = (code: string, error: string): CreateError => ({ code, error });
const digits = (phone: string) => phone.replace(/\D/g, "").replace(/^48(?=\d{9}$)/, "");

/** one booking at a time in this process: two guests tapping the same table cannot both win */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
}

/**
 * Check, assign tables, save, notify (lib/hooks.ts → reservationCreated).
 * Error codes: invalid, disabled, too_many, past, too_soon, too_far, closed, outside_hours (also a
 * time off the slot grid, for guests), unknown_table, no_fit, taken (the chosen table went to
 * somebody else), full (nothing free at that time), call (party too large to place online), duplicate.
 * Guests on the site get every rule; staff sources (admin, phone, telegram, pos) may book outside
 * the lead time and seat a party at any table that is free; `opts.force` skips the rest.
 */
export function createReservation(input: CreateInput, opts: CreateOpts = {}): Promise<Reservation | CreateError> {
  return serial(() => create(input, opts));
}

async function create(input: CreateInput, opts: CreateOpts): Promise<Reservation | CreateError> {
  const web = input.source === "web";
  const force = !!opts.force && !web;
  const name = (input.name ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  const phone = (input.phone ?? "").trim().slice(0, 30);
  const email = (input.email ?? "").trim().slice(0, 120) || undefined;
  const guests = Math.floor(Number(input.guests));
  if (!isDate(input.date) || !isTime(input.time) || !Number.isFinite(guests) || guests < 1) return fail("invalid", "Podaj dzień, godzinę i liczbę osób.");
  if (name.length < 2) return fail("invalid", "Podaj imię lub nazwisko gościa.");
  if (web && digits(phone).length < 7) return fail("invalid", "Podaj numer telefonu.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail("invalid", "Ten e-mail wygląda na niepełny.");

  const w = await world();
  const cfg = w.settings.reservations;
  const today = local().date;
  const from = startOf(input.date, input.time);
  const to = from + cfg.durationMin;

  if (web && !cfg.enabled) return fail("disabled", "Rezerwacje online są wyłączone — zapraszamy telefonicznie.");
  if (!force) {
    if (guests > cfg.maxGuests && web) return fail("too_many", `Online rezerwujemy stoliki do ${cfg.maxGuests} osób — przy większej grupie prosimy o telefon.`);
    if (to <= w.now || (web && from < w.now)) return fail("past", "Ten termin już minął.");
    if (web && from < w.now + cfg.leadMin) return fail("too_soon", `Online rezerwujemy z wyprzedzeniem co najmniej ${cfg.leadMin} min — na już prosimy o telefon.`);
    if (web && input.date > addDays(today, cfg.maxDaysAhead)) return fail("too_far", `Rezerwacje przyjmujemy najwyżej ${cfg.maxDaysAhead} dni naprzód.`);
    const win = bookableWindow(w.settings, input.date);
    if (hoursOn(w.settings, input.date).closed) return fail("closed", "W ten dzień restauracja jest nieczynna.");
    const m = toMin(input.time);
    if (win.closed || m < win.open || m > win.last) return fail("outside_hours", `Tego dnia rezerwujemy stoliki od ${fromMin(win.open)} do ${fromMin(Math.max(win.open, win.last))}.`);
    // the site only offers the start times of slotsOn(): a guest cannot book 18:07 by sending it by hand
    if (web && (m - win.open) % slotStep(cfg) !== 0) return fail("outside_hours", `Online rezerwujemy stoliki co ${slotStep(cfg)} min, licząc od ${fromMin(win.open)}.`);
  }
  if (web && w.reservations.some((r) => digits(r.phone) === digits(phone) && r.date === input.date && overlaps({ from: startOf(r.date, r.time), to: startOf(r.date, r.time) + r.durationMin, kind: "reservation" }, from, to)))
    return fail("duplicate", "Na ten numer telefonu jest już rezerwacja o tej porze.");

  const busy = busyMap(w);
  let chosen: Table[];
  if (input.tableIds?.length) {
    const ids = [...new Set(input.tableIds)];
    chosen = ids.map((id) => w.tables.find((t) => t.id === id)).filter((t): t is Table => !!t);
    if (chosen.length !== ids.length) return fail("unknown_table", "Nie ma takiego stolika.");
    if (!force) {
      const clash = chosen.find((t) => !isFree(busy.get(t.id), from, to));
      if (clash) return fail("taken", `Stolik ${clash.label} jest o tej porze zajęty.`);
      const seats = chosen.reduce((s, t) => s + t.seats, 0);
      if (guests > seats && (web || chosen.length === 1)) return fail("no_fit", `Stolik ${joinLabels(chosen.map((t) => t.label))} ma ${seats} miejsc — to za mało dla ${guests} osób.`);
      if (web && chosen.length === 1 && guests < minSeatsOf(chosen[0])) return fail("no_fit", `Stolik ${chosen[0].label} trzymamy dla większych grup (od ${minSeatsOf(chosen[0])} osób).`);
    }
  } else {
    const c = candidates(w, busy, guests, from, to);
    if (c.singles.length) chosen = [c.singles[0]];
    else if (c.joined) chosen = c.joined;
    else if (force) chosen = [];
    else if (!c.possible) return fail("call", `Dla ${guests} osób nie dobierzemy stolika automatycznie — prosimy o telefon, ustawimy salę.`);
    else return fail("full", "O tej godzinie wszystkie pasujące stoliki są zajęte.");
  }

  const taken = new Set((await db.list("reservations")).map((r) => r.code));
  let code = shortCode("ZK");
  for (let i = 0; i < 20 && taken.has(code); i++) code = shortCode("ZK");
  const now = new Date().toISOString();
  const reservation: Reservation = {
    id: uid(),
    code,
    token: secret(),
    date: input.date,
    time: input.time,
    durationMin: cfg.durationMin,
    guests,
    tableIds: chosen.map((t) => t.id),
    name,
    phone,
    ...(email ? { email } : {}),
    ...(input.note?.trim() ? { note: input.note.trim().slice(0, 500) } : {}),
    ...(input.occasion?.trim() ? { occasion: input.occasion.trim().slice(0, 60) } : {}),
    locale: input.locale,
    status: input.status ?? (web && !cfg.autoConfirm ? "pending" : "confirmed"),
    source: input.source,
    createdAt: now,
    updatedAt: now,
  };
  await db.save("reservations", reservation);

  // another server instance may have booked the same table in the same instant: the earlier one keeps it
  if (!force && reservation.tableIds.length) {
    const rival = (await db.list("reservations")).find(
      (r) => r.id !== reservation.id && holdsTable(r) && r.tableIds.some((id) => reservation.tableIds.includes(id)) && overlaps({ from: startOf(r.date, r.time), to: startOf(r.date, r.time) + r.durationMin, kind: "reservation" }, from, to) && (r.createdAt < now || (r.createdAt === now && r.id < reservation.id)),
    );
    if (rival) {
      await db.remove("reservations", reservation.id);
      return fail("taken", "Ten stolik został przed chwilą zarezerwowany.");
    }
  }
  await reservationCreated(reservation);
  return reservation;
}

/**
 * Move a reservation to other tables (panel → "Zmień stolik"). Checks that the new tables are
 * free for that visit unless `force`.
 */
export async function moveReservation(id: string, tableIds: string[], opts: CreateOpts = {}): Promise<Reservation | CreateError> {
  return serial(async () => {
    const r = await db.get("reservations", id);
    if (!r) return fail("invalid", "Nie ma takiej rezerwacji.");
    const w = await world();
    const ids = [...new Set(tableIds)];
    const chosen = ids.map((t) => w.tables.find((x) => x.id === t)).filter((t): t is Table => !!t);
    if (chosen.length !== ids.length) return fail("unknown_table", "Nie ma takiego stolika.");
    if (!opts.force) {
      const busy = busyMap(w, r.id);
      const from = startOf(r.date, r.time);
      const clash = chosen.find((t) => !isFree(busy.get(t.id), from, from + r.durationMin));
      if (clash) return fail("taken", `Stolik ${clash.label} jest o tej porze zajęty.`);
    }
    const moved = await db.update("reservations", id, (doc) => {
      doc.tableIds = ids;
      doc.updatedAt = new Date().toISOString();
    });
    if (!moved) return fail("invalid", "Nie ma takiej rezerwacji.");
    // guests already at the table: the live floor follows them
    if (moved.status === "seated") {
      const { setTableLive } = await import("./reservations");
      const until = new Date(instant(moved.date, moved.time).getTime() + moved.durationMin * 60000).toISOString();
      for (const t of r.tableIds.filter((t) => !ids.includes(t))) await setTableLive(t, "free", { by: "panel" });
      for (const t of ids.filter((t) => !r.tableIds.includes(t))) await setTableLive(t, "occupied", { until, note: `${moved.name} · ${moved.guests} os.`, by: "panel" });
    }
    return moved;
  });
}

/* ───────────────────────────── staff board ───────────────────────────── */

export type ResBrief = Pick<Reservation, "id" | "code" | "date" | "time" | "guests" | "name" | "phone" | "note" | "occasion" | "status" | "tableIds" | "source"> & {
  /** when the visit ends, "HH:mm" */
  end: string;
  /** "5 i 6" */
  tables: string;
};
export type StaffTable = PlanTable & {
  minSeats: number;
  /** live state as it reads right now (expired blocks are already free) */
  live: TableLive;
  liveUntil?: string;
  liveNote?: string;
  state: TableState;
  /** a reservation running right now on this table (guests seated or still awaited) */
  current?: ResBrief;
  /** the next reservation of this table today */
  next?: ResBrief;
};
export type StaffBoard = {
  now: string;
  date: string;
  time: string;
  durationMin: number;
  floor: Settings["floor"];
  tables: StaffTable[];
  state: Record<string, TableState>;
  /** today's reservations, every status, by time */
  reservations: ResBrief[];
  free: number;
};

/** Everything the staff screen and the panel's live floor show: the room now + today's bookings (with names). */
export async function staffBoard(date?: string): Promise<StaffBoard> {
  const [settings, allTables, all] = await Promise.all([db.settings(), db.list("tables"), db.list("reservations")]);
  const tables = allTables.filter((t) => t.active).sort(byLabel);
  const nowDate = new Date();
  const here = local(nowDate);
  const day = date && isDate(date) ? date : here.date;
  const w: World = { settings, tables, reservations: all.filter(holdsTable), now: em(nowDate) };
  const busy = busyMap(w);
  const label = new Map(tables.map((t) => [t.id, t.label]));
  const brief = (r: Reservation): ResBrief => ({
    id: r.id,
    code: r.code,
    date: r.date,
    time: r.time,
    guests: r.guests,
    name: r.name,
    phone: r.phone,
    note: r.note,
    occasion: r.occasion,
    status: r.status,
    tableIds: r.tableIds,
    source: r.source,
    end: local(instant(r.date, r.time).getTime() + r.durationMin * 60000).time,
    tables: joinLabels(r.tableIds.map((id) => label.get(id) ?? id.replace(/^t/, ""))),
  });
  const state: Record<string, TableState> = {};
  const out: StaffTable[] = tables.map((t) => {
    const list = (busy.get(t.id) ?? []).filter((b) => b.reservation).sort((a, b) => a.from - b.from);
    const current = list.find((b) => b.from <= w.now && b.to > w.now)?.reservation;
    const next = list.find((b) => b.from > w.now && b.reservation!.date === here.date)?.reservation;
    const live = liveSpan(t, w.now, settings.reservations.durationMin);
    state[t.id] = stateOf(busy.get(t.id) ?? [], w.now, w.now + SOON_MIN);
    return { ...planTable(t), minSeats: minSeatsOf(t), live: live?.kind ?? "free", liveUntil: live ? t.liveUntil : undefined, liveNote: live ? t.liveNote : undefined, state: state[t.id], current: current && brief(current), next: next && brief(next) };
  });
  return {
    now: nowDate.toISOString(),
    date: day,
    time: here.time,
    durationMin: settings.reservations.durationMin,
    floor: settings.floor,
    tables: out,
    state,
    reservations: all.filter((r) => r.date === day).sort((a, b) => a.time.localeCompare(b.time) || a.createdAt.localeCompare(b.createdAt)).map(brief),
    free: out.filter((t) => t.state === "free" || t.state === "soon").length,
  };
}

/**
 * Housekeeping for a room nobody tidied up: expired live states are written back as "free" and
 * visits that should have ended over an hour ago are closed, so every reader of `tables` sees the
 * truth. Called from route handlers only (never while a page renders).
 */
export async function sweepLive(): Promise<void> {
  const [settings, tables, reservations] = await Promise.all([db.settings(), db.list("tables"), db.list("reservations")]);
  const duration = settings.reservations.durationMin;
  const forgotten = reservations.filter((r) => r.status === "seated" && em(Date.now()) - (startOf(r.date, r.time) + r.durationMin) >= OVERSTAY_MIN);
  if (forgotten.length) {
    const { setReservationStatus } = await import("./reservations");
    for (const r of forgotten) await setReservationStatus(r.id, "completed", "auto");
  }
  const stale = tables.filter((t) => t.live !== "free" && !liveSpan(t, em(Date.now()), duration));
  for (const s of stale)
    await db.update("tables", s.id, (t) => {
      if (t.live === "free" || liveSpan(t, em(Date.now()), duration)) return; // changed in the meantime
      t.live = "free";
      delete t.liveUntil;
      delete t.liveNote;
    });
}
