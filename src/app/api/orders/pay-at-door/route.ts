import { db } from "@/lib/db";
import { orderFail, payAtDoor } from "@/lib/orders";

/**
 * The payment page's "Zapłacę przy odbiorze": an unpaid online order switches to cash or card at
 * the door and goes to the kitchen. Body { token, method: "cash" | "card_on_delivery" } → { ok: true }.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { token?: unknown; method?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token : "";
  const method = body?.method === "cash" || body?.method === "card_on_delivery" ? body.method : null;
  const order = token ? await db.find("orders", (o) => o.token === token) : undefined;
  if (!order) return Response.json(orderFail("bad_input"), { status: 404 });
  if (!method) return Response.json(orderFail("bad_payment"), { status: 400 });
  const result = await payAtDoor(order, method);
  if ("error" in result) return Response.json(result, { status: 409 });
  return Response.json({ ok: true, paid: result.payment.status === "paid" });
}
