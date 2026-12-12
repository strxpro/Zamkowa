import { z } from "zod";
import { joinLabels } from "@/components/floor/logic";
import { createReservation } from "@/lib/availability";
import { db, kv } from "@/lib/db";
import { occasionKeys, reserve } from "@/lib/dict/reserve";
import { locales } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const Body = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  guests: z.number().int().min(1).max(99),
  /** omitted or empty → we pick the table */
  tableIds: z.array(z.string().max(60)).max(4).optional(),
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(7).max(30),
  email: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
  occasion: z.enum(occasionKeys).optional(),
  locale: z.enum(locales).default("pl"),
});

/** at most 6 booking attempts per address in 10 minutes */
async function limited(request: Request): Promise<boolean> {
  const ip = (request.headers.get("x-forwarded-for")?.split(",")[0] || request.headers.get("x-real-ip") || "local").trim().slice(0, 60);
  const key = `rl:res:${ip}:${Math.floor(Date.now() / 600_000)}`;
  const n = (await kv.get<number>(key)) ?? 0;
  if (n >= 6) return true;
  await kv.set(key, n + 1);
  return false;
}

const statusOf: Record<string, number> = { taken: 409, full: 409, duplicate: 409, disabled: 403 };

/**
 * POST /api/reservations — a guest books a table on the site.
 * 201 { ok, reservation: { code, token, status, … } } · 4xx { error, code }: the page shows its own
 * text for `code` (lib/dict/reserve.ts → errors); "taken" sends the guest back to the floor plan.
 */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Sprawdź dane rezerwacji.", code: "invalid" }, { status: 422 });
  if (await limited(request)) return Response.json({ error: "Za dużo prób. Odczekaj kilka minut albo zadzwoń.", code: "rate" }, { status: 429 });
  const b = parsed.data;
  const result = await createReservation({
    date: b.date,
    time: b.time,
    guests: b.guests,
    tableIds: b.tableIds?.length ? b.tableIds : undefined,
    name: b.name,
    phone: b.phone,
    email: b.email || undefined,
    note: b.note || undefined,
    // staff read the occasion in Polish whatever language the guest used
    occasion: b.occasion ? reserve.pl.occasions[b.occasion] : undefined,
    locale: b.locale,
    source: "web",
  });
  if ("error" in result) return Response.json(result, { status: statusOf[result.code] ?? 422 });
  const tables = await db.list("tables");
  return Response.json(
    {
      ok: true,
      reservation: {
        code: result.code,
        token: result.token,
        status: result.status,
        date: result.date,
        time: result.time,
        guests: result.guests,
        tableIds: result.tableIds,
        tables: joinLabels(result.tableIds.map((id) => tables.find((t) => t.id === id)?.label ?? id), reserve[b.locale].and),
        email: result.email ?? null,
      },
    },
    { status: 201 },
  );
}
