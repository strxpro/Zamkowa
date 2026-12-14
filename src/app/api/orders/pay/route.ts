import { db } from "@/lib/db";
import { confirmOnlinePayment, orderFail, payAgain, payState } from "@/lib/orders";

/** "Zapłać teraz" (tracking page, payment page) for an unpaid online order → { url } (Stripe Checkout) or { paid: true }. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token : "";
  const order = token ? await db.find("orders", (o) => o.token === token) : undefined;
  if (!order) return Response.json(orderFail("bad_input"), { status: 404 });
  const result = await payAgain(order);
  return Response.json(result, { status: "error" in result ? (result.code === "expired" ? 409 : 502) : 200 });
}

// the payment page asks every few seconds while the bank confirms: Stripe is asked at most every 3 s per order
const asked = new Map<string, number>();

/** GET ?token=… → { state }: where the payment of this order stands (lib/orders.ts payState). */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  let order = token ? await db.find("orders", (o) => o.token === token) : undefined;
  if (!order) return Response.json({ error: "Nie ma takiego zamówienia." }, { status: 404 });
  if (Date.now() - (asked.get(order.id) ?? 0) > 3000) {
    asked.set(order.id, Date.now());
    if (asked.size > 500) asked.delete(asked.keys().next().value as string);
    order = await confirmOnlinePayment(order);
  }
  return Response.json({ state: payState(order) }, { headers: { "Cache-Control": "no-store" } });
}
