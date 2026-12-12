import { db } from "@/lib/db";
import { orderFail, payAgain } from "@/lib/orders";

/** "Zapłać teraz" on the tracking page of an unpaid online order → { url } (Stripe Checkout) or { paid: true }. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token : "";
  const order = token ? await db.find("orders", (o) => o.token === token) : undefined;
  if (!order) return Response.json(orderFail("bad_input"), { status: 404 });
  const result = await payAgain(order);
  return Response.json(result, { status: "error" in result ? 502 : 200 });
}
