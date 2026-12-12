import { posError, posGuard, posJson, posLog } from "@/lib/pos";
import { findReservation, reservationStatusLabel, setReservationStatus } from "@/lib/reservations";
import { reservationStatuses, type ReservationStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

/** POST /api/pos/reservations/<id or code>/status { status } — seated, completed, no_show, cancelled, confirmed… */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await posGuard(request);
  if (g instanceof Response) return g;
  const { id } = await params;
  const status = (g.body as { status?: unknown } | undefined)?.status;
  if (typeof status !== "string" || !reservationStatuses.includes(status as ReservationStatus)) return posError(400, "bad_request", `status musi być jednym z: ${reservationStatuses.join(", ")}.`);
  const r = await findReservation(decodeURIComponent(id));
  if (!r) return posError(404, "not_found", "Nie ma takiej rezerwacji.");
  const out = await setReservationStatus(r.id, status as ReservationStatus, "pos");
  if ("error" in out) {
    await posLog("reservation.status", { id: r.id, status }, "failed", { note: out.error });
    return posError(409, "not_applied", out.error);
  }
  await posLog("reservation.status", { id: r.id, code: r.code, status }, "applied", { summary: `${r.code} ${r.name}: ${reservationStatusLabel[out.status].toLowerCase()}` });
  return posJson({ ok: true, id: out.id, code: out.code, status: out.status });
}
