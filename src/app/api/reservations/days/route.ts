import { daysFor } from "@/lib/availability";

export const dynamic = "force-dynamic";

/**
 * GET /api/reservations/days?guests=N
 * The booking calendar: every bookable day from today on with `closed`, the number of start times
 * that can still be booked (`slots`) and how many of them have room for a party of N (`free`).
 */
export async function GET(request: Request) {
  const guests = Math.floor(Number(new URL(request.url).searchParams.get("guests") ?? 2));
  if (!(guests >= 1 && guests <= 99)) return Response.json({ error: "Podaj guests." }, { status: 400 });
  return Response.json({ guests, days: await daysFor(guests) }, { headers: { "Cache-Control": "no-store" } });
}
