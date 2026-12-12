import { visitOptions } from "@/lib/availability";

export const dynamic = "force-dynamic";

/**
 * GET /api/reservations/states?date=YYYY-MM-DD&time=HH:mm&guests=N
 * State of every table for a visit starting then (free / soon / taken / blocked), the table(s) we
 * would pick ourselves for that party and, for "soon" tables, until when they are free.
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const date = q.get("date") ?? "";
  const time = q.get("time") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return Response.json({ error: "Podaj date=YYYY-MM-DD i time=HH:mm." }, { status: 400 });
  const guests = Math.max(1, Math.floor(Number(q.get("guests") ?? 2)) || 2);
  return Response.json({ date, time, guests, ...(await visitOptions(date, time, guests)) }, { headers: { "Cache-Control": "no-store" } });
}
