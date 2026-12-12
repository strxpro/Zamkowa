"use server";
/**
 * Server actions of the "Sala" screen: the live floor (same taps as the staff screen) and the
 * floor-plan editor (writes the `tables` collection and settings.floor).
 */
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { sweepLive } from "@/lib/availability";
import { db } from "@/lib/db";
import { holdsTable, staffAction, type StaffAction } from "@/lib/reservations";
import { accents, reservationStatuses, type Table } from "@/lib/types";
import { local } from "@/lib/util";

type Result = { ok?: string; error?: string };

const Tap = z.discriminatedUnion("action", [
  z.object({ action: z.literal("table"), tableId: z.string().max(80), live: z.enum(["free", "occupied", "blocked"]), until: z.string().max(40).optional(), note: z.string().max(80).optional() }),
  z.object({ action: z.literal("reservation"), id: z.string().max(80), status: z.enum(reservationStatuses) }),
]);

/** One tap on the live floor. */
export async function floorTap(input: StaffAction): Promise<Result> {
  await requireAdmin();
  const p = Tap.safeParse(input);
  if (!p.success) return { error: "Nie rozumiem tego polecenia." };
  const out = await staffAction(p.data, "panel");
  await sweepLive().catch(() => {});
  return out;
}

const L = z.object({ pl: z.string().trim().max(60).optional(), en: z.string().trim().max(60).optional(), it: z.string().trim().max(60).optional() });
const unit = z.number().finite();
const TableIn = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  label: z.string().trim().min(1).max(6),
  seats: z.number().int().min(1).max(40),
  minSeats: z.number().int().min(1).max(40).optional(),
  zoneId: z.string().max(40),
  shape: z.enum(["round", "square", "rect", "booth"]),
  x: unit,
  y: unit,
  w: unit.min(20).max(600),
  h: unit.min(20).max(600),
  rotation: unit.min(-180).max(360).optional(),
  active: z.boolean(),
});
const Plan = z.object({
  width: unit.min(300).max(4000),
  height: unit.min(300).max(4000),
  zones: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]{1,40}$/), name: L, accent: z.enum(accents) })).min(1).max(12),
  decor: z
    .array(z.object({ id: z.string().max(60), kind: z.enum(["wall", "bar", "door", "window", "plant", "fireplace", "stairs", "label"]), x: unit, y: unit, w: unit.min(4).max(4000), h: unit.min(4).max(4000), rotation: unit.optional(), text: L.optional() }))
    .max(120),
  tables: z.array(TableIn).max(120),
});
export type PlanInput = z.input<typeof Plan>;

/**
 * Save the whole plan. Tables keep what is happening at them right now (live state); a table that
 * still has guests coming cannot be removed — move those bookings first.
 */
export async function savePlan(input: PlanInput): Promise<Result> {
  await requireAdmin();
  const p = Plan.safeParse(input);
  if (!p.success) return { error: "Układ ma błąd — sprawdź numery stolików i liczbę miejsc." };
  const plan = p.data;
  const zoneIds = new Set(plan.zones.map((z) => z.id));
  if (zoneIds.size !== plan.zones.length) return { error: "Dwie strefy mają ten sam identyfikator." };
  if (plan.zones.some((z) => !z.name.pl)) return { error: "Każda strefa potrzebuje polskiej nazwy." };
  const ids = new Set<string>();
  const labels = new Set<string>();
  for (const t of plan.tables) {
    if (ids.has(t.id)) return { error: `Stolik ${t.label} występuje dwa razy.` };
    ids.add(t.id);
    if (labels.has(t.label.toLowerCase())) return { error: `Dwa stoliki mają numer ${t.label}.` };
    labels.add(t.label.toLowerCase());
    if (!zoneIds.has(t.zoneId)) return { error: `Stolik ${t.label} nie ma strefy.` };
    if (t.minSeats && t.minSeats > t.seats) return { error: `Stolik ${t.label}: „od ilu osób” nie może być większe niż liczba miejsc.` };
  }

  const [current, reservations] = await Promise.all([db.list("tables"), db.list("reservations")]);
  const today = local().date;
  const coming = reservations.filter((r) => holdsTable(r) && r.date >= today);
  const removed = current.filter((t) => !ids.has(t.id));
  const stuck = removed.find((t) => coming.some((r) => r.tableIds.includes(t.id)));
  if (stuck) return { error: `Stolik ${stuck.label} ma jeszcze rezerwacje — najpierw przenieś je na inny stolik.` };

  const round = (n: number) => Math.round(n);
  const fit = (v: number, size: number, max: number) => Math.min(Math.max(0, round(v)), Math.max(0, max - size));
  const old = new Map(current.map((t) => [t.id, t]));
  const next: Table[] = plan.tables.map((t) => {
    const was = old.get(t.id);
    const w = round(t.w);
    const h = round(t.h);
    const row: Table = { id: t.id, label: t.label, seats: t.seats, zoneId: t.zoneId, shape: t.shape, x: fit(t.x, w, plan.width), y: fit(t.y, h, plan.height), w, h, active: t.active, live: was?.live ?? "free" };
    if (t.minSeats) row.minSeats = t.minSeats;
    if (t.rotation) row.rotation = round(t.rotation) % 360;
    if (was?.liveUntil) row.liveUntil = was.liveUntil;
    if (was?.liveNote) row.liveNote = was.liveNote;
    return row;
  });
  await db.saveMany("tables", next);
  for (const t of removed) await db.remove("tables", t.id);
  const clean = (text?: z.infer<typeof L>) => {
    if (!text) return undefined;
    const out = Object.fromEntries(Object.entries(text).filter(([, v]) => !!v));
    return Object.keys(out).length ? out : undefined;
  };
  await db.updateSettings((s) => {
    s.floor = {
      width: round(plan.width),
      height: round(plan.height),
      zones: plan.zones.map((z) => ({ id: z.id, name: clean(z.name) ?? { pl: z.id }, accent: z.accent })),
      decor: plan.decor.map((d) => ({ id: d.id, kind: d.kind, x: round(d.x), y: round(d.y), w: round(d.w), h: round(d.h), ...(d.rotation ? { rotation: round(d.rotation) % 360 } : {}), ...(clean(d.text) ? { text: clean(d.text) } : {}) })),
    };
  });
  return { ok: `Układ zapisany: ${next.length} stolików.` };
}
