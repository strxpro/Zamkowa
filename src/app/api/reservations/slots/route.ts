import { bookableWindow, slotsFor } from "@/lib/availability";
import { db } from "@/lib/db";
import { fromMin } from "@/lib/util";

export const dynamic = "force-dynamic";

/**
 * GET /api/reservations/slots?date=YYYY-MM-DD&guests=N
 * Bookable start times of that day with the number of suitable free tables at each (0 = full).
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const date = q.get("date") ?? "";
  const guests = Math.floor(Number(q.get("guests") ?? 2));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(guests >= 1 && guests <= 99)) return Response.json({ error: "Podaj date=YYYY-MM-DD i guests." }, { status: 400 });
  const [slots, settings] = await Promise.all([slotsFor(date, guests), db.settings()]);
  const win = bookableWindow(settings, date);
  return Response.json(
    {
      date,
      guests,
      closed: win.closed,
      // the hours we take bookings for that day (the last start is well before closing)
      from: win.closed ? null : fromMin(win.open),
      to: win.closed ? null : fromMin(win.last),
      slots: slots.map((s) => ({ time: s.time, free: s.free })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
