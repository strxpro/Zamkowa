import { after } from "next/server";
import { z } from "zod";
import { staffBoard, sweepLive, type StaffBoard } from "@/lib/availability";
import { db } from "@/lib/db";
import { followupsSoon } from "@/lib/followup";
import { isOpenOrder, orderFlow, setOrderStatus } from "@/lib/orders";
import { safeEqual } from "@/lib/pos";
import { staffAction } from "@/lib/reservations";
import { orderStatuses, reservationStatuses, type Order, type OrderStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

/** One kitchen ticket: what the cook needs, nothing else. */
export type ScreenOrder = Pick<Order, "id" | "code" | "type" | "status" | "note" | "when" | "promisedAt" | "createdAt" | "total" | "tip"> & {
  lines: { qty: number; name: string; note?: string }[];
  name: string;
  phone: string;
  street?: string;
  paid: boolean;
  /** statuses that may follow (lib/orders.ts → orderFlow) */
  next: OrderStatus[];
};
export type ScreenData = StaffBoard & { orders: ScreenOrder[] };

async function allowed(token: string) {
  const expected = (await db.settings()).integrations.screenToken;
  return !!expected && !!token && safeEqual(token, expected);
}

/** GET /api/screen/<token> — everything the staff screen shows; polled every 5 s. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await allowed(token))) return Response.json({ error: "not_found" }, { status: 404 });
  await sweepLive().catch((e) => console.error("[screen] sweep", e));
  // the screen polls all day: it also wakes the "Czy smakowało?" e-mails (≤ once per 5 min)
  after(followupsSoon);
  const [board, orders] = await Promise.all([staffBoard(), db.list("orders", { since: new Date(Date.now() - 36 * 3600_000).toISOString() })]);
  const data: ScreenData = {
    ...board,
    orders: orders
      // an online order the guest has not paid yet has not reached the kitchen (lib/orders.ts announce)
      .filter((o) => isOpenOrder(o) && !(o.payment.method === "online" && o.payment.status === "unpaid"))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((o) => ({
        id: o.id,
        code: o.code,
        type: o.type,
        status: o.status,
        note: o.note,
        when: o.when,
        promisedAt: o.promisedAt,
        createdAt: o.createdAt,
        total: o.total,
        tip: o.tip ?? 0,
        lines: o.lines.map((l) => ({ qty: l.qty, name: l.name, note: l.note })),
        name: o.customer.name,
        phone: o.customer.phone,
        street: o.address ? `${o.address.street}, ${o.address.city}` : undefined,
        paid: o.payment.status === "paid",
        next: orderFlow[o.status],
      })),
  };
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}

const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("table"), tableId: z.string().max(80), live: z.enum(["free", "occupied", "blocked"]), until: z.string().max(40).optional(), note: z.string().max(80).optional() }),
  z.object({ action: z.literal("reservation"), id: z.string().max(80), status: z.enum(reservationStatuses) }),
  z.object({ action: z.literal("order"), id: z.string().max(80), status: z.enum(orderStatuses), etaMin: z.number().int().min(1).max(240).optional() }),
]);

/** POST /api/screen/<token> — one tap on the screen: table state, reservation status, order status. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await allowed(token))) return Response.json({ error: "not_found" }, { status: 404 });
  const parsed = Action.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Nie rozumiem tego polecenia." }, { status: 422 });
  const a = parsed.data;
  if (a.action === "order") {
    const o = await setOrderStatus(a.id, a.status, { by: "screen", etaMin: a.etaMin });
    return "error" in o ? Response.json(o, { status: 409 }) : Response.json({ ok: `Zamówienie ${o.code} zaktualizowane` });
  }
  const out = await staffAction(a, "screen");
  return Response.json(out, { status: "error" in out ? 409 : 200 });
}
