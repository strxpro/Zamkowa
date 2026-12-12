import { db } from "@/lib/db";
import { orderStatusLabel, setOrderStatus } from "@/lib/orders";
import { posError, posGuard, posJson, posLog } from "@/lib/pos";
import { orderStatuses, type OrderStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

/** POST /api/pos/orders/<id or code>/status { status, etaMin? } — the kitchen screen / till moves an order on. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await posGuard(request);
  if (g instanceof Response) return g;
  const key = decodeURIComponent((await params).id);
  const b = (g.body ?? {}) as { status?: unknown; etaMin?: unknown };
  if (typeof b.status !== "string" || !orderStatuses.includes(b.status as OrderStatus)) return posError(400, "bad_request", `status musi być jednym z: ${orderStatuses.join(", ")}.`);
  if (b.etaMin !== undefined && !(typeof b.etaMin === "number" && Number.isInteger(b.etaMin) && b.etaMin >= 1 && b.etaMin <= 240)) return posError(400, "bad_request", "etaMin to liczba minut od 1 do 240.");
  const order = (await db.get("orders", key)) ?? (await db.find("orders", (o) => o.code.toLowerCase() === key.toLowerCase()));
  if (!order) return posError(404, "not_found", "Nie ma takiego zamówienia.");
  const out = await setOrderStatus(order.id, b.status as OrderStatus, { by: "pos", etaMin: b.etaMin as number | undefined });
  if ("error" in out) {
    await posLog("order.status", { id: order.id, status: b.status }, "failed", { note: out.error });
    return posError(409, "not_applied", out.error);
  }
  await posLog("order.status", { id: out.id, code: out.code, status: out.status, etaMin: b.etaMin }, "applied", { summary: `${out.code}: ${orderStatusLabel[out.status].toLowerCase()}` });
  return posJson({ ok: true, id: out.id, code: out.code, status: out.status, promisedAt: out.promisedAt ?? null });
}
