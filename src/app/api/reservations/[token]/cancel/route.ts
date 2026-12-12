import { db } from "@/lib/db";
import { guestCanCancel, setReservationStatus } from "@/lib/reservations";

export const dynamic = "force-dynamic";

/** POST /api/reservations/<token>/cancel — the guest cancels through their own secret link. */
export async function POST(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = token.length >= 12 ? await db.find("reservations", (x) => x.token === token) : undefined;
  if (!r) return Response.json({ error: "Nie ma takiej rezerwacji." }, { status: 404 });
  if (r.status === "cancelled") return Response.json({ ok: true, status: "cancelled" });
  if (!guestCanCancel(r)) return Response.json({ error: "Tej rezerwacji nie da się już odwołać online.", code: "late" }, { status: 409 });
  const out = await setReservationStatus(r.id, "cancelled", "guest");
  if ("error" in out) return Response.json(out, { status: 409 });
  return Response.json({ ok: true, status: out.status });
}
