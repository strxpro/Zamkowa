import { staffBoard } from "@/lib/availability";
import { t } from "@/lib/i18n";
import { applyIncoming, posError, posGuard, posJson, posLog, posRead, resolveTableChanges } from "@/lib/pos";

export const dynamic = "force-dynamic";

/** GET /api/pos/tables — every table with its live status and what is booked on it today. */
export async function GET(request: Request) {
  const g = await posGuard(request);
  if (g instanceof Response) return g;
  const board = await staffBoard();
  await posRead("read.tables");
  const zone = new Map(board.floor.zones.map((z) => [z.id, t(z.name, "pl")]));
  const brief = (r: (typeof board.tables)[number]["next"]) => (r ? { id: r.id, code: r.code, time: r.time, end: r.end, guests: r.guests, name: r.name, status: r.status } : null);
  return posJson({
    time: board.now,
    tables: board.tables.map((x) => ({
      id: x.id,
      label: x.label,
      seats: x.seats,
      zone: zone.get(x.zoneId) ?? x.zoneId,
      /** set by staff or the till: free | occupied | blocked */
      status: x.live,
      until: x.liveUntil ?? null,
      note: x.liveNote ?? null,
      /** what a guest walking in sees: free | soon (reserved within 90 min) | taken | blocked */
      availability: x.state,
      current: brief(x.current),
      next: brief(x.next),
    })),
  });
}

/**
 * POST /api/pos/tables { tables: [{ label | id, status: "free" | "occupied" | "blocked", until?, note? }] }
 * Applied at once: the state of a table is operational, not content.
 */
export async function POST(request: Request) {
  const g = await posGuard(request);
  if (g instanceof Response) return g;
  const input = (g.body as { tables?: unknown } | undefined)?.tables;
  if (!Array.isArray(input) || !input.length) return posError(400, "bad_request", "Oczekujemy { tables: [{ label | id, status, until?, note? }] }.");
  const { changes, skipped, summary } = await resolveTableChanges(input);
  if (!changes.length) {
    await posLog("table.status", g.body, "rejected", { note: skipped.map((s) => `#${s.index}: ${s.reason}`).join("; ").slice(0, 400) });
    return posError(422, "no_valid_changes", "Żaden z przesłanych stolików nie dał się zaktualizować.", { skipped });
  }
  const applied = await applyIncoming({ id: "", at: new Date().toISOString(), direction: "in", type: "table.status", payload: { tables: changes }, status: "applied" });
  await posLog("table.status", { tables: changes }, "error" in applied ? "failed" : "applied", { summary, note: "error" in applied ? applied.error : skipped.length ? `pominięto ${skipped.length}` : undefined });
  if ("error" in applied) return posError(409, "not_applied", applied.error, { skipped });
  return posJson({ ok: true, applied: changes.length, summary, skipped });
}
