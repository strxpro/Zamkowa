import { db } from "@/lib/db";
import { posError, posGuard, posJson, posRead } from "@/lib/pos";
import { orderStatuses, type Order, type OrderStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

/** what the till gets about an order: no tracking-link secret, no e-mail */
const shape = (o: Order) => ({
  id: o.id,
  code: o.code,
  type: o.type,
  status: o.status,
  lines: o.lines,
  subtotal: o.subtotal,
  deliveryFee: o.deliveryFee,
  packagingFee: o.packagingFee ?? 0,
  tip: o.tip,
  total: o.total,
  payment: { method: o.payment.method, status: o.payment.status },
  customer: { name: o.customer.name, phone: o.customer.phone },
  address: o.address ? { street: o.address.street, city: o.address.city, postal: o.address.postal ?? null, note: o.address.note ?? null } : null,
  when: o.when,
  note: o.note ?? null,
  promisedAt: o.promisedAt ?? null,
  createdAt: o.createdAt,
  updatedAt: o.updatedAt,
});

/** GET /api/pos/orders?since=ISO&status=new,accepted — orders created since then (default: the last 24 h). */
export async function GET(request: Request) {
  const g = await posGuard(request);
  if (g instanceof Response) return g;
  const q = new URL(request.url).searchParams;
  const sinceRaw = q.get("since");
  const since = sinceRaw ? Date.parse(sinceRaw) : Date.now() - 24 * 3600_000;
  if (Number.isNaN(since)) return posError(400, "bad_request", "since musi być datą ISO 8601, np. 2026-01-31T10:00:00Z.");
  const wanted = (q.get("status") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const bad = wanted.find((s) => !orderStatuses.includes(s as OrderStatus));
  if (bad) return posError(400, "bad_request", `Nieznany status „${bad}”. Dozwolone: ${orderStatuses.join(", ")}.`);
  const orders = (await db.list("orders", { since: new Date(since).toISOString() })).filter((o) => !wanted.length || wanted.includes(o.status)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  await posRead("read.orders", { ...(sinceRaw ? { since: sinceRaw } : {}), ...(wanted.length ? { status: wanted.join(",") } : {}) });
  return posJson({ time: new Date().toISOString(), orders: orders.map(shape) });
}
