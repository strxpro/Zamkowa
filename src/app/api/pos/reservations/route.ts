import { joinLabels } from "@/components/floor/logic";
import { createReservation } from "@/lib/availability";
import { db } from "@/lib/db";
import { posError, posGuard, posJson, posLog, posRead } from "@/lib/pos";
import type { Reservation, Table } from "@/lib/types";
import { local } from "@/lib/util";

export const dynamic = "force-dynamic";

/** what the till gets about a booking: no manage-link secret, no e-mail */
const shape = (r: Reservation, tables: Table[]) => ({
  id: r.id,
  code: r.code,
  date: r.date,
  time: r.time,
  durationMin: r.durationMin,
  guests: r.guests,
  tableIds: r.tableIds,
  tables: r.tableIds.map((id) => tables.find((t) => t.id === id)?.label ?? id),
  name: r.name,
  phone: r.phone,
  note: r.note ?? null,
  occasion: r.occasion ?? null,
  status: r.status,
  source: r.source,
  createdAt: r.createdAt,
});

/** GET /api/pos/reservations?date=YYYY-MM-DD (default: today) */
export async function GET(request: Request) {
  const g = await posGuard(request);
  if (g instanceof Response) return g;
  const date = new URL(request.url).searchParams.get("date") || local().date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return posError(400, "bad_request", "date musi mieć postać YYYY-MM-DD.");
  const [all, tables] = await Promise.all([db.list("reservations"), db.list("tables")]);
  await posRead("read.reservations", { date });
  return posJson({ date, reservations: all.filter((r) => r.date === date).sort((a, b) => a.time.localeCompare(b.time)).map((r) => shape(r, tables)) });
}

/**
 * POST /api/pos/reservations { date, time, guests, name, phone?, note?, tables?: [label | id], force? }
 * A booking taken at the till. Without `tables` we pick the smallest free table that fits.
 */
export async function POST(request: Request) {
  const g = await posGuard(request);
  if (g instanceof Response) return g;
  const b = (g.body ?? {}) as { date?: unknown; time?: unknown; guests?: unknown; name?: unknown; phone?: unknown; note?: unknown; tables?: unknown; force?: unknown };
  const tables = await db.list("tables");
  let tableIds: string[] | undefined;
  if (Array.isArray(b.tables) && b.tables.length) {
    tableIds = [];
    for (const ref of b.tables) {
      const t = tables.find((x) => x.id === String(ref) || x.label.toLowerCase() === String(ref).toLowerCase());
      if (!t) return posError(422, "unknown_table", `Nie ma stolika „${String(ref)}”.`);
      tableIds.push(t.id);
    }
  }
  const result = await createReservation(
    {
      date: String(b.date ?? ""),
      time: String(b.time ?? ""),
      guests: Number(b.guests),
      tableIds,
      name: typeof b.name === "string" ? b.name : "",
      phone: typeof b.phone === "string" ? b.phone : "",
      note: typeof b.note === "string" ? b.note : undefined,
      locale: "pl",
      source: "pos",
    },
    { force: b.force === true },
  );
  if ("error" in result) {
    await posLog("reservation.create", g.body, "rejected", { note: result.error });
    return posError(result.code === "taken" || result.code === "full" ? 409 : 422, result.code, result.error);
  }
  await posLog("reservation.create", { id: result.id, code: result.code }, "applied", { summary: `${result.name}, ${result.date} ${result.time}, ${result.guests} os.${result.tableIds.length ? `, stolik ${joinLabels(result.tableIds.map((id) => tables.find((t) => t.id === id)?.label ?? id))}` : ""}` });
  return posJson({ ok: true, reservation: shape(result, tables) }, 201);
}
