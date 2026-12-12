"use server";
/**
 * Server actions of the reservations screen. Everything goes through lib/availability.ts and
 * lib/reservations.ts (the same functions the booking page, the staff screen and Telegram use),
 * so e-mails, the bot, the live floor and the till always hear about a change.
 */
import { z } from "zod";
import type { TableState } from "@/components/floor/logic";
import { requireAdmin } from "@/lib/auth";
import { createReservation, moveReservation, tableStatesExcept, visitOptions } from "@/lib/availability";
import { db } from "@/lib/db";
import { setReservationStatus } from "@/lib/reservations";
import { reservationStatuses, type ReservationStatus } from "@/lib/types";

type Result = { ok?: string; error?: string; code?: string };

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const isTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

const done: Record<ReservationStatus, string> = {
  pending: "Rezerwacja czeka na potwierdzenie.",
  confirmed: "Potwierdzona — gość dostał wiadomość.",
  seated: "Goście przy stoliku.",
  completed: "Wizyta zakończona, stolik wolny.",
  cancelled: "Rezerwacja odwołana.",
  no_show: "Oznaczone: nie przyszli. Stolik wolny.",
};

export async function setStatus(id: string, status: ReservationStatus): Promise<Result> {
  await requireAdmin();
  if (!reservationStatuses.includes(status)) return { error: "Nieznany status." };
  const r = await setReservationStatus(String(id), status, "panel");
  return "error" in r ? r : { ok: done[r.status] };
}

/** What the room looks like for one visit: used by the "add" sheet, "change table" and the preview. */
export async function roomAt(date: string, time: string, guests: number, exceptId?: string): Promise<{ state: Record<string, TableState>; suggested: string[] } | { error: string }> {
  await requireAdmin();
  if (!isDate(date) || !isTime(time)) return { error: "Podaj dzień i godzinę." };
  const n = Math.max(1, Math.floor(Number(guests)) || 1);
  if (exceptId) return { state: await tableStatesExcept(String(exceptId), date, time), suggested: [] };
  const o = await visitOptions(date, time, n);
  return { state: o.state, suggested: o.suggested };
}

const Add = z.object({
  date: z.string().refine(isDate),
  time: z.string().refine(isTime),
  guests: z.number().int().min(1).max(200),
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().max(30),
  note: z.string().trim().max(500).optional(),
  tableIds: z.array(z.string().max(80)).max(6).optional(),
  source: z.enum(["phone", "admin"]),
  force: z.boolean().optional(),
});

/** A booking taken over the phone or at the door. `force` = "mimo zajętości". */
export async function addReservation(input: z.input<typeof Add>): Promise<Result> {
  await requireAdmin();
  const p = Add.safeParse(input);
  if (!p.success) return { error: "Uzupełnij dzień, godzinę, liczbę osób i imię gościa." };
  const { force, ...data } = p.data;
  const r = await createReservation({ ...data, tableIds: data.tableIds?.length ? data.tableIds : undefined, note: data.note || undefined, locale: "pl", status: "confirmed" }, { force });
  if ("error" in r) return r;
  return { ok: `Zapisane: ${r.name}, ${r.time} (${r.code}).` };
}

export async function changeTable(id: string, tableIds: string[], force = false): Promise<Result> {
  await requireAdmin();
  const ids = Array.isArray(tableIds) ? tableIds.map(String).slice(0, 6) : [];
  if (!ids.length) return { error: "Wybierz stolik." };
  const r = await moveReservation(String(id), ids, { force: !!force });
  return "error" in r ? r : { ok: "Stolik zmieniony." };
}

const Rules = z.object({
  enabled: z.boolean(),
  autoConfirm: z.boolean(),
  slotMin: z.number().int().min(10).max(120),
  durationMin: z.number().int().min(30).max(360),
  leadMin: z.number().int().min(0).max(2880),
  maxGuests: z.number().int().min(1).max(60),
  maxDaysAhead: z.number().int().min(1).max(365),
  delayMin: z.number().int().min(0).max(120),
  reminderHours: z.number().int().min(0).max(72),
});

export async function saveRules(input: z.input<typeof Rules>): Promise<Result> {
  await requireAdmin();
  const p = Rules.safeParse(input);
  if (!p.success) return { error: "Sprawdź liczby — któraś jest poza zakresem." };
  await db.updateSettings((s) => {
    s.reservations = { ...s.reservations, ...p.data };
  });
  return { ok: "Zasady rezerwacji zapisane." };
}
